import {panelProfile} from '../public/contract-panels.js'
import { displayName as sourceName } from '../public/display-name.js'
import {financialYear, fy} from '../public/money-scope.js'
import type {EndedSeat} from './seo-titles'
import {publicContractQuery, supplierContractsHTML, supplierNoticeHTML} from '../public/contracts-table.js'
import {decodeHTMLStrict} from 'entities'
import {receiptGraph} from '../public/donor-disclosure.js'
import { shortDate, shortMoney } from '../public/format.js'
import { profileHouses, earlierSeats, profileAffiliations, profileLeadHTML, type ProfileLead } from '../public/profile-jurisdictions.js'
import { askBlockHTML } from '../public/growth-modules.js'
import { nextStepsHTML, supplierEvidence, memberNextSteps, memberVoteSteps } from '../public/next-steps.js'
import { sourceLineHTML } from '../public/party-page.js' // labels.js, through its stamped re-export: one copy in the bundle
import { memberSeats, memberRosterSources, type SeatMember, type MemberRosterSource } from '../public/member-seats.js'
import { receiptHeadline } from '../public/money-explain.js'
import { personUrl, partyUrl } from '../public/party-page.js'
import {sponsorPerson} from '../public/sponsor-person.js'
import sponsorParties from '../public/facts/sponsor-parties.json' with {type:'json'}
import {VIC_RESULTS, vicFormerRole, type VicTermRow} from '../public/vic-term.js'
import {rosterProfileParty, type RosterSeatParty, type RosterListObservation} from '../public/roster-party.js'
import {sittingWeekLink, sydneyDay} from '../public/hubs-data.js'
import {divisionReading, type DivisionCoverage, divisionPlain, billNoteRepair, billStripTitle, billStripStage} from '../public/division-markdown.js'
import {votedAgainstParty, votedAgainstPartyHTML} from '../public/division-against-party.js'
import {guardTableURL,parseQuery,serializeQuery,type DataTableConfig} from '../public/datatable.js'
import {interestTableData,interestTableConfig,partyMoneyData,partyMoneyTableConfig,registerTableHTML} from '../public/register-tables.js'
import {chamberLabel, machineLabelHTML, machineNoticeHTML, partyLabelHTML} from '../public/party-page.js'
import {heldBackTranscriptsHTML, chairRoleTranscriptsHTML, noHansardHeldHTML} from '../public/held-back-transcripts.js'
import {voteTableConfig, personVoteKeys, namesakeVotesLine, personVoteRecords, votingRows, voteTablePage, voteTableHTML, billDivisionTablesHTML, voteScopeLine} from '../public/vote-tables.js'
import type {Query} from '../public/datatable.js'
import {personVideos, videoSectionHTML, type VideoRow} from '../public/video-card.js'
import {agencyTopRows, type AgencyTopRow} from '../public/agency-top-suppliers.js'
import {recentVotesBucket, recentVotesBucketPath, votesBucketPath, VOTES_NAMES_PATH} from '../public/recent-votes-buckets.js'
import {partyFold, partyMoneyBucket, partyMoneyBucketPath, partyOverview, partyOverviewPath} from '../public/party-money-buckets.js'
import {SUPPLIER_ID_RE, supplierRowsPath, SUPPLIERS_META_PATH} from '../public/supplier-row-buckets.js'
import {BILL_TITLES_PATH} from '../public/bill-titles.js'
import {readPartyPages, partyPageCoverage} from '../public/party-page.js'
/** Crawlable answers from the same static projections the application reads.
 * All lists are bounded; source strings and URLs cross one escaping boundary. */
export type ReadAsset = <T>(path: string) => Promise<T>
export interface RenderedContent { html: string; description?: string; prev?: string; next?: string; page?: number; party?: string; voteRows?: readonly object[] }
interface Person {
  name: string; full?: string; pid?: string; party?: string | null; party_now?: string | null;
  current?: boolean; states: string[]; chambers: string[]; speeches?: number | null;
  speech_scope?: unknown;
  /** A list-only profile: no speeches attributed (public/held-back-transcripts.js noHansardHeldHTML). */
  roster_only?: boolean;
  /** Known only from a seat roster (src/index.ts loadPeople): no verified vote, pay or interests id. */
  rosterOnly?: { asOf?: string; seats: string[] };
  /** `end`: the day a seat they have left for another ended. */
  representation?: { electorate: string; jurisdiction: string; chamber: string; end?: string }[];
}
interface Seat {
  slug: string; name: string; url: string; jurisdiction: string; chamber: string
  representation_status?: string; representation_as_of?: string
  representatives?: { party?: string | null; person?: { name?: string; legacy_person_id?: string; aliases?: string[]; source_url?: string } }[]
}
interface Bill {
  key: string; title: string; short_title?: string; status?: string; status_as_of?: string;
  /** A dead bill's exact ending in words ("Removed from the Notice Paper"); absent otherwise. */
  ended_label?: string;
  sponsor?: string; sponsor_person_id?: string; sponsor_party?: string; portfolio?: string; introduced?: string;
  sponsors?: { name: string; person_id?: string | null; party?: string | null }[];
  sources?: { kind: string; url: string }[];
  key_dates?: { stage: string; date: string; house: string | null; url: string; event_raw?: string; negatived?: boolean }[];
  divisions?: Division[];
  division_titles?: Record<string,string>;
  summary?: { attribution?: string; sentences?: string[]; changes?: string[]; affected?: string; as_of?: string; source_version?: string; describes_version?: string };
}
export interface Division {
  key: string; slug?: string; name?: string; question?: string; date?: string; house?: string | null;
  jurisdiction?: string; ayes?: number; noes?: number; result?: string; outcome?: string;
  source_url?: string; url?: string; stage?: string;
  party_tallies?: { party: string; votes: Record<string,number> }[];
  recorded_ayes?: number; recorded_noes?: number; unknown_party_count?: number;
  members?: { name: string; person_id?: string; person_slug?: string; party?: string; vote: string; party_source?: { basis: string; url?: string | null; source_party?: string }; party_withheld?: { source_party: string; reason?: string } }[];
  bills?: { key: string; title: string; url?: string }[];
  /** Set by the division export when the chamber's own dated party record covers this date (scripts/vote_parties.py). */
  _meta?: DivisionCoverage & { party_dated?: { record: string; from: string; through: string } };
}
interface Vote { question?: string; name?: string; title?: string; stage?: string; date?: string; vote?: string; division_slug?: string; source_url?: string }
interface Votes { name: string; jurisdiction: string; for?: Vote[]; against?: Vote[] }
interface RecentVotes { _meta: { schema: number; source: string; coverage: string }; people: Record<string, { name: string; jurisdiction: string; recent: Vote[] }> }
interface Interest {
  source_url?: string; total: number; as_at?: string; ocr_rows?: number; unread_pages?: number;
  buckets: Record<string, { count: number; items: { description: string; holder?: string | null; kind?: string; page?: number; date?: string; url?: string }[] }>;
}
interface MoneyNode { id: string; label: string; kind: string; industry?: string; aliases?: string[]; total: number }
interface MoneyGraph { meta: { sourceShort?: string; source?: string; coverage?: string; source_url?: string }; nodes: MoneyNode[]; edges: { source: string; target: string; total: number; grant?: boolean; flow?: string }[] }
const PAGE_SIZE = 50
export const escapeHtml = (value: unknown): string => String(value ?? '').slice(0,5000).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!))
const fold = (s: string) => s.normalize('NFKC').replace(/[‘’ʼ`]/g, "'").replace(/\s+/g,' ').trim().toLowerCase()
const human = (s: string | null | undefined) => String(s ?? '').replace(/_/g,' ')
/** A dead bill's exact ending when the export names one (`ended_label`), else its status. */
const billStatusText = (b: { status?: string; ended_label?: string }, fallback: string) => b.ended_label?.trim() || human(b.status || fallback)
const count = (n: number) => n.toLocaleString('en-AU')
const currency = (n: number) => new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD',maximumFractionDigits:0}).format(n)
// A chamber code by name (labels.js); a written-out stage house ("Assent") as written, never a code.
const chamber = (s: string | null | undefined = '') => !s ? 'Chamber not recorded' : chamberLabel(s) || (/^[a-z_]+$/.test(s) ? 'Chamber not recorded' : s)
export function safeHref(value: string): string | null {
  if(value.length>2048) return null
  if (/^\/(?!\/)/.test(value)) return value
  try { const url = new URL(value); return /^https?:$/.test(url.protocol) ? url.href : null } catch { return null }
}
const link = (href: string, label: string, rel = '') => {
  const safe = safeHref(href)
  return safe ? `<a href="${escapeHtml(safe)}"${rel ? ` rel="${rel}"` : ''}>${escapeHtml(label)}</a>` : escapeHtml(label)
}
const original = (url?: string) => url && safeHref(url) ? `<p>${link(url,'View original','noopener noreferrer')}</p>` : ''
/** One step of a breadcrumb trail after Home; the last step is the page itself. */
export interface Crumb { label: string; href?: string }
const CRUMB_SEP = '<svg class="crumb-sep" viewBox="0 0 6 10" aria-hidden="true"><path d="M1 1l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>'
/** The app's breadcrumb strip (`setCrumbs` in app.js), written by the server for
 *  pages the app never boots on. It sits ahead of the page's own block, directly
 *  under the masthead; once the app takes a page over it is hidden with
 *  #prerender and the app's own #crumbs speaks instead. No trail, no strip. */
export function crumbsHTML(items: Crumb[] = []): string {
  const trail = crumbSteps(items)
  if (!trail.length) return ''
  const steps = trail.map((it, i) => {
    const here = i === trail.length - 1
    const text = escapeHtml(it.label)
    const el = it.href ? `<a class="crumb-label" href="${escapeHtml(it.href)}">${text}</a>` : `<span class="crumb-label">${text}</span>`
    return `<li${here ? ' class="crumb-here" aria-current="page"' : ''}>${i ? CRUMB_SEP : ''}${el}</li>`
  }).join('')
  return `<nav class="crumbs prerender-crumbs" aria-label="Breadcrumb"><ol class="wrap crumbs-list">${steps}</ol></nav>`
}
/** A trail as it is shown, Home first: each label on one line (60 characters
 *  at most), each ancestor's address checked, the page itself unlinked. The
 *  strip and the page's BreadcrumbList both read it, so they cannot differ. */
export function crumbSteps(items: Crumb[] = []): { label: string; href: string | null }[] {
  if (!items.length) return []
  const trail: Crumb[] = [{ label: 'Home', href: '/' }, ...items]
  const label = (s: string) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > 60 ? `${t.slice(0, 59).trimEnd()}…` : t }
  return trail.map((it, i) => ({ label: label(it.label), href: i < trail.length - 1 && it.href ? safeHref(it.href) || null : null }))
}
/** The trail a renderer already printed into its block (server-only pages
 *  write their own strip), after Home; null when the block has none. */
export function printedTrail(html: string | null | undefined): Crumb[] | null {
  const strip = /<nav class="crumbs prerender-crumbs"[^>]*>([\s\S]*?)<\/nav>/.exec(html || '')?.[1]
  if (!strip) return null
  const steps = [...strip.matchAll(/<(a|span) class="crumb-label"(?: href="([^"]*)")?>([\s\S]*?)<\/\1>/g)]
    .map(([, , href, text]) => ({ label: decodeHTMLStrict(text.replace(/<[^>]+>/g, '')), ...(href ? { href: decodeHTMLStrict(href) } : {}) }))
  return steps.slice(1)
}
/** The text of a block's first heading: the name the page gives itself. */
export function headingOf(html: string | null | undefined): string {
  const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(html || '')?.[1]
  return h1 ? decodeHTMLStrict(h1.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim() : ''
}
/** The crawlable answer: one title, one sentence, the body. No kicker: the
 *  title says what the page is once (principle 3), and a server-only page's
 *  breadcrumb says where it sits. */
export function answerBlock(title: string, description: string, body = '', crumbs: Crumb[] = []): string {
  body = associationCaveat(body, `${description} ${body}`)
  return `${crumbsHTML(crumbs)}<section id="prerender" class="wrap"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p>${body}</section>`
}
/** Pages whose whole text is served by the Worker, copied from their panel in index.html. */
export const SERVER_PANELS: ReadonlySet<string> = new Set(['privacy', 'support', 'terms', 'security', 'methods', 'about', 'stats'])
/**
 * The server-rendered copy of an information or policy page: the inner
 * markup of its panel in the shell (index.html), so the page a crawler or a
 * reader without scripts gets and the app's panel have one source. It keeps the
 * section anchors for readers without scripts; spa-shell.js drops the copy's
 * ids once the panel is back, and `.spa-ready #prerender` hides it. Section
 * depth keeps the nested coverage sections whole. Null for an unclosed panel.
 */
export function panelPrerender(shell: string, name: string): string | null {
  if (!SERVER_PANELS.has(name)) return null
  const start = new RegExp(`<section id="panel-${name}"[^>]*>`).exec(shell)
  if (!start) return null
  const bodyStart = start.index + start[0].length
  let depth = 1
  const tags = /<\/?section\b[^>]*>/g
  tags.lastIndex = bodyStart
  for (let tag; (tag = tags.exec(shell));) {
    depth += tag[0].startsWith('</') ? -1 : 1
    if (!depth) return `<section id="prerender" class="wrap policy-page" data-panel-copy="${name}">${shell.slice(bodyStart, tag.index)}</section>`
  }
  return null
}
export const ASSOCIATION_CAVEAT = 'An association does not prove influence.'
export function associationCaveat(body: string, facts: string): string {
  const money = /\$|\bmoney\b|receipts|donations|funding|contracts|grants|expenditure/i.test(facts)
  const politics = /politic|parliamentarian|member|party|parties|vote|electoral|Labor|Liberal/i.test(facts)
  if(!money || !politics || body.includes(ASSOCIATION_CAVEAT)) return body
  const line=`<p>${ASSOCIATION_CAVEAT}</p>`
  return /<\/section>\s*$/.test(body) ? body.replace(/<\/section>\s*$/,line+'</section>') : body+line
}
/** Dated official chamber lists for full-name profiles (public/data/roster-list-parties.json). */
export const ROSTER_LIST_PARTIES_PATH = '/data/roster-list-parties.json'
export type RosterLists = readonly RosterListObservation[] | null | undefined
/** A verified seat roster's party, else the latest dated official list's (public/roster-party.js). */
const rosterParty = (p: Person, seats?: readonly Seat[] | null, lists?: RosterLists): RosterSeatParty | null =>
  rosterProfileParty(p, seats, lists)
/** Explicit current party, then dated seat evidence, then the historical record;
 *  a dated chamber list fills an omission only (public/roster-party.js). */
export function personParty(p: Person, seats?: readonly Seat[] | null, lists?: RosterLists): {party: string; roster: RosterSeatParty | null} | null {
  const roster = rosterParty(p, seats, lists)
  if (roster) return {party: roster.party, roster}
  const own = p.party_now || p.party
  if (own) return {party: own, roster: null}
  return null
}
export function partyLine(p: Person, seats?: readonly Seat[] | null, lists?: RosterLists): string {
  const dated = rosterParty(p, seats, lists)
  if (dated) return `${dated.party} (parliamentary roster as at ${shortDate(dated.as_of)})${p.party ? `; formerly ${p.party}` : ''}`
  // Preserve the roster's tri-state: false is former; missing is not evidence of retirement.
  const party = p.party_now || p.party
  if (!party) return 'Party not recorded'
  if (p.current === false) return `Formerly ${party}`
  const former = p.party_now && p.party && fold(p.party_now) !== fold(p.party) ? `; formerly ${p.party}` : ''
  return `${party}${former}${p.current === undefined ? ' (recorded affiliation)' : ''}`
}
const personHref = (p: Person, slugs: Map<string,string>) => slugs.has(p.name) ? `/subject/person/${slugs.get(p.name)}` : personUrl(p.name)
function paginate(url: URL, rows: { href: string; label: string; detail?: string }[], title: string, description: string): RenderedContent {
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const requested = Number(url.searchParams.get('page') || 1)
  const page = Number.isSafeInteger(requested) && requested > 0 ? Math.min(requested,pageCount) : 1
  const href = (n: number) => { const next = new URL(url); next.searchParams.set('page', String(n)); return next.pathname + next.search }
  const prev = page > 1 ? href(page - 1) : undefined, next = page < pageCount ? href(page + 1) : undefined
  const body = `<p>${count(rows.length)} entries. Page ${page} of ${pageCount}.</p><ul>${rows.slice((page-1)*PAGE_SIZE,page*PAGE_SIZE).map(r => `<li>${link(r.href,r.label)}${r.detail ? `: ${escapeHtml(r.detail)}` : ''}</li>`).join('')}</ul>` +
    `<nav aria-label="Directory pages">${prev ? link(prev,'Previous page','prev') : ''}${prev && next ? ' · ' : ''}${next ? link(next,'Next page','next') : ''}</nav>`
  return { html: answerBlock(title,description,body), prev, next, page }
}
const optional = async <T>(read: ReadAsset, path: string): Promise<T | null> => read<T>(path).catch(() => null)

type PartyReceipts = { meta: MoneyGraph['meta']; label: string; rows: ReturnType<typeof partyMoneyData>['rows']; scope?: string }
/**
 * A party's disclosed-receipt rows from one money graph: its bucket (public/party-money-buckets.js),
 * or the whole graph when the bucket is unreadable. Null when the graph has no such party.
 */
async function partyReceipts(read: ReadAsset, path: string, party: string): Promise<PartyReceipts | null> {
  const key = partyFold(party)
  const bucket = await optional<{meta: MoneyGraph['meta']; parties: Record<string, {label: string; rows: PartyReceipts['rows']; scope?: string}>}>(read,partyMoneyBucketPath(path,partyMoneyBucket(key)))
  if (bucket?.parties && bucket.meta) return Object.hasOwn(bucket.parties,key) ? {meta: bucket.meta, ...bucket.parties[key]} : null
  const graph = await optional<MoneyGraph>(read,path)
  const node = graph?.nodes.find(n=>n.kind==='party' && fold(n.label)===fold(party))
  return graph && node ? {meta: graph.meta, label: node.label, ...partyMoneyData(graph,node.id)} : null
}
type VoteData = Record<string, Votes | Record<string,string[]>>
/**
 * A member's vote keys and the votes.json records under them: votes.json's name index and the
 * member's buckets (public/recent-votes-buckets.js), or the whole file when any is unreadable.
 */
async function personVotesFor(read: ReadAsset, p: Person): Promise<{keys: string[]; voteData: VoteData | null; namesake: string}> {
  const states = p.rosterOnly ? p.states : null
  const names = await optional<{_names: Record<string,string[]>}>(read,VOTES_NAMES_PATH)
  if (names?._names) {
    const keys = personVoteKeys(p.name,p.pid,names,states), namesake = namesakeVotesLine(p.name,names,states)
    const parts = await Promise.all([...new Set(keys.map(recentVotesBucket))].map(bucket => optional<{people: VoteData}>(read,votesBucketPath(bucket))))
    if (parts.every(part => part?.people)) return {keys, namesake, voteData: Object.fromEntries(parts.flatMap(part => Object.entries(part!.people)))}
  }
  const voteData = await optional<VoteData>(read,'/votes.json')
  return {keys: personVoteKeys(p.name,p.pid,voteData,states), voteData, namesake: namesakeVotesLine(p.name,voteData,states)}
}
/**
 * The recorded votes for these person keys: their buckets of /seo/recent-votes.json
 * (public/recent-votes-buckets.js), or the whole file when a bucket is unreadable.
 */
async function recentVotesFor(read: ReadAsset, keys: string[]): Promise<RecentVotes | null> {
  if (!keys.length) return null
  const parts = await Promise.all([...new Set(keys.map(recentVotesBucket))].map(bucket => optional<RecentVotes>(read,recentVotesBucketPath(bucket))))
  if (!parts.every(part => part?.people)) return optional<RecentVotes>(read,'/seo/recent-votes.json')
  if (parts.length === 1) return parts[0]
  return {_meta: parts[0]!._meta, people: Object.fromEntries(parts.flatMap(part => Object.entries(part!.people)))}
}
export async function renderPersonAnswer(p: Person, read: ReadAsset, slugs: Map<string,string>, profileUrl?: string, tableState: URLSearchParams | Query = {}): Promise<RenderedContent> {
  const tableParams=tableState instanceof URLSearchParams ? tableState : new URLSearchParams(serializeQuery(tableState,'vr'))
  const tableQuery=parseQuery(tableParams,'vr')
  const registerHTML=(config:DataTableConfig)=>registerTableHTML(config,undefined,new URL('https://local.invalid/?'+tableParams))
  const [interests, seats, bills, sponsored, heldBackCounts, chairRoleCounts, video, rosterLists] = await Promise.all([
    optional<{people: Record<string,unknown>; _by_name: Record<string,string>}>(read,'/interests/index.json'),
    optional<{index_url: string}>(read,'/electorates/manifest.json').then(m => m ? optional<{electorates: Seat[]}>(read,m.index_url) : null),
    // The bill fields profiles use (public/bill-titles.js), else the whole index.
    optional<{bills: Bill[]}>(read,BILL_TITLES_PATH).then(titles => Array.isArray(titles?.bills) ? titles : optional<{bills: Bill[]}>(read,'/bills/index.json')),
    optional<{sponsored: Record<string,string[]>}>(read,'/seo-links.json'),
    optional<Record<string, number>>(read,'/data/held-back-transcripts.json'),
    optional<Record<string, number>>(read,'/data/chair-role-transcripts.json'),
    optional<{videos: VideoRow[]}>(read,'/video/senate.json'),
    optional<{observations: RosterListObservation[]}>(read,ROSTER_LIST_PARTIES_PATH),
  ])
  const lists = rosterLists?.observations
  const display = p.full && p.speech_scope ? p.full : p.name
  const seatList = seats?.electorates || null
  // A seat they have left, for another or at the 2026 Victorian election, is never listed as if they held it.
  const left = !!vicFormerRole(p,seatList as VicTermRow[] | null), seatHeld = (r: {end?: string}) => !r.end && !left
  const description = `${display}. ${partyLine(p,seatList,lists)}. ${[...(p.representation || [])].sort((a,b)=>Number(!!a.end)-Number(!!b.end)).map((r,i)=>`${seatHeld(r) ? '' : i ? 'formerly ' : 'Formerly '}${r.electorate}, ${chamber(r.chamber)}`).join('; ') || p.chambers.map(chamber).join(', ')}.`
  let body = '<h2>Party and representation</h2><ul>'
  const party = personParty(p,seatList,lists)?.party
  body += `<li>${party ? link(partyUrl(party),partyLine(p,seatList,lists)) : 'Party not recorded'}</li>`
  for (const r of p.representation || []) {
    const seat = seats?.electorates.find(e=>fold(e.name)===fold(r.electorate) && e.jurisdiction===r.jurisdiction && e.chamber===r.chamber)
    body += `<li>${seat ? link(seat.url,r.electorate) : escapeHtml(r.electorate)} — ${escapeHtml(chamber(r.chamber))}${seatHeld(r) ? '' : ' (former)'}</li>`
  }
  body += `</ul>${original(profileUrl)}<p>${link('/parliamentarians.json','Parliamentarian data (JSON)')}. Recorded representation can include historical seats; affiliation with no current-roster flag is not verified as current or former.</p>`
  // The notes on what the speech count leaves out sit with the speeches, never in the head.
  body += noHansardHeldHTML(p) + heldBackTranscriptsHTML(p.pid, heldBackCounts) + chairRoleTranscriptsHTML(p.pid, chairRoleCounts)
  // The Senate's own video of a first speech, matched to this roster row by the fetcher; nothing when there is none.
  body += videoSectionHTML('First speech',personVideos(video?.videos,slugs.get(p.name),p),{id:'ssr-first-speech',after:`<p class="video-more">${link('/video/senate?kind=first-speech','All first speeches')}</p>`})
  // The rows "Next in the record" takes its latest votes from (personBootBlocks); none read for a scoped speaker.
  let voteRows: ReturnType<typeof votingRows> | undefined
  if (!p.speech_scope) {
    const {keys, voteData, namesake} = await personVotesFor(read,p)
    const {rows, recorded: hasRecent} = personVoteRecords(keys,voteData,await recentVotesFor(read,keys))
    const votes = (rows as Vote[]).sort((a,b)=>String(b.date || '').localeCompare(String(a.date || '')))
    voteRows = votingRows(votes,bills?.bills || [])
    if (votes.length) {
      const config = voteTableConfig(keys, hasRecent ? 'Recorded votes' : 'Latest bill votes')
      config.id += '-ssr'
      const divisionsTotal = keys.reduce((sum,key)=>sum+(Number((voteData as Record<string,{divisions_total?: unknown}> | null)?.[key]?.divisions_total)||0),0)
      body += `<p class="votes-scope">${escapeHtml(voteScopeLine(votes.length,divisionsTotal,hasRecent))}</p>`
      body += voteTableHTML(config,voteTablePage(voteRows,config,tableQuery))
      body += '<p>This list covers the votes in OPAX’s published data. Only formal divisions leave a per-member record. Party position is shown only when the vote source records it.</p>'
      body += `<p>Source: ${hasRecent ? link('/seo/recent-votes.json','OPAX recorded-vote data') : `${link('/votes.json','OPAX bill-vote data')} (They Vote For You and state Hansard)`}.</p>`
    }
    if (namesake) body += `<p class="votes-scope">${escapeHtml(namesake)}</p>`
    // The federal register is by name for a person with no id in it, so never for a state member known only from a seat.
    const id = p.pid && interests?.people[p.pid] ? p.pid : p.rosterOnly && !p.states.includes('federal') ? undefined : interests?._by_name[fold(p.name)]
    const register = id && /^[\w-]+$/.test(id) ? await optional<Interest>(read,`/interests/${id}.json`) : null
    if (register) {
      body += '<h2>Declared interests</h2>'
      if (register.as_at) body += `<p>Updated ${escapeHtml(shortDate(register.as_at))}</p>`
      body += `<p>${count(register.total)} recorded entries${register.as_at ? ` in the latest register snapshot, as at ${escapeHtml(register.as_at)}` : ''}.</p>`
      const {rows} = interestTableData(register)
      const config = interestTableConfig(rows)
      config.id = 'ssr-interests-table'
      body += registerHTML(config)
      body += '<p>Entries include statements and notified changes; they do not establish current holdings. Date is the notification date where supplied, otherwise the register snapshot date. Check the official entry.</p>'
      body += original(register.source_url)
      if (register.ocr_rows || register.unread_pages) body += `<p>Some entries use OCR. ${register.unread_pages || 0} unread source pages; check the original register.</p>`
    }
  }
  body += '<h2>Receipt sources to their party</h2><p>Receipts to a party are not personal payments to this member. An association does not prove influence.</p>'
  const graphs = [['/graph/money-receipts.json','AEC'],['/graph/money.qld.json','ECQ'],['/graph/money.vic.json','VEC']] as const
  const received = party ? await Promise.all(graphs.map(async ([path, source]) => {
    // A deep link into a filtered table still needs every row. For ordinary profiles
    // the release build has already computed the same figures across the full graph.
    const full = [...tableParams.keys()].some(k => k.startsWith(`partyMoney${source}.`))
    if (!full) {
      const data = await optional<{meta: MoneyGraph['meta']; parties: Record<string,ReturnType<typeof partyOverview>>}>(read,partyOverviewPath(path))
      const key = partyFold(party)
      if (data?.meta && data.parties) return Object.hasOwn(data.parties,key) ? {meta:data.meta, ...data.parties[key]} : null
    }
    const record = await partyReceipts(read,path,party)
    if (!record || full) return record
    return {meta:record.meta, ...partyOverview(record)}
  })) : []
  for (const [i,found] of received.entries()) {
    const source = graphs[i][1]
    if (!found) continue
    const {meta, label, scope} = found
    body += `<h3>${escapeHtml(source)} disclosed receipts</h3><p>${escapeHtml(fy(meta.coverage || ''))}</p>${scope ? `<p>${escapeHtml(scope)}</p>` : ''}`
    if ('rows' in found) {
      body += registerHTML(partyMoneyTableConfig(found.rows,`person-party-money-${source.toLowerCase()}`,`partyMoney${source}`,'person',{party:label,jurisdiction:({AEC:'federal',ECQ:'qld',VEC:'vic'} as Record<string,string>)[source]}))
    } else if (found.sources) {
      body += `<p>${link(partyUrl(label),label)} recorded ${currency(found.value)} from ${count(found.sources)} ${found.sources === 1 ? 'source' : 'sources'}.</p><h4>Largest recorded amounts</h4>`
      body += '<ul>' + found.largest.map(r => `<li>${r.href ? link(r.href,sourceName(r.label).replace(/\bLTD\b/g,'Ltd')) : escapeHtml(sourceName(r.label))} — ${currency(r.total)}</li>`).join('') + '</ul>'
      body += `<p>${link(personHref(p,slugs)+'?partyMoney'+source+'.page=1#person-party-money-'+source.toLowerCase(),'View all '+source+' receipt sources')}</p>`
    }
    body += `<p>Source: ${escapeHtml(meta.sourceShort || meta.source || source)}. Federal and state returns are shown separately and never summed.</p>${original(meta.source_url || (source==='AEC' ? 'https://transparency.aec.gov.au/' : source==='ECQ' ? 'https://disclosures.ecq.qld.gov.au/' : 'https://disclosures.vec.vic.gov.au/'))}`
  }
  const owned = sponsored?.sponsored[p.pid || p.name] || []
  if (owned.length) body += `<h2>Bills sponsored</h2><ul>${owned.slice(0,30).map(key=>`<li>${link(`/bill/${key}`,bills?.bills.find(b=>b.key===key)?.title || key)}</li>`).join('')}</ul>`
  return {html:answerBlock(display,description,body),description,party:party || undefined,voteRows}
}

/**
 * A person answer's title set in the app's own header (app.js subjectSkeleton
 * and the person tag line): the 112 px portrait circle, the name, and one meta
 * line with the party dot, the seat, the house and the parliament. The app's
 * header then fills this in place instead of replacing a bare title, so the
 * name does not drop down the page when the portrait arrives. A reviewed
 * introduction can stand in for the summary immediately after the head.
 */
export function personHeadPrerender(html: string, p: Pick<Person,'name'|'full'|'current'|'states'|'chambers'|'representation'|'speech_scope'>, opts: {party?: string; portraitId?: string | null; ended?: EndedSeat; source?: string; blocks?: string; lead?: ProfileLead | null; seatsNow?: readonly {chamber?: string; jurisdiction?: string}[]}): string {
  const display = p.full && p.speech_scope ? p.full : p.name
  const portrait = opts.portraitId
    ? `<img class="subject-portrait" src="/photos/${encodeURIComponent(opts.portraitId)}.webp" alt="${/^\d+$/.test(opts.portraitId) ? 'Official portrait' : 'Portrait'} of ${escapeHtml(display)}" width="112" height="112">`
    : '<span class="subject-portrait subject-portrait-blank" aria-hidden="true"></span>'
  // The app's own rule (profileHouses): a house the roster shows a sitting member in now,
  // "formerly" for any other, and none where nothing says which is current. A sitting member's
  // current seats in the electorate file (seatsNow, as app.js reads them) make a house current;
  // without them only an open dated service record does.
  const held = profileHouses(p, opts.seatsNow ? [...opts.seatsNow] : undefined)
  const nowHouses = held.rows.filter(r => r.status === 'current')
  const recorded = (p.representation || []).filter(r => !r.end).filter(r => !nowHouses.length || nowHouses.some(h => h.chamber === r.chamber))
  const seats = [...new Set(recorded.map(r => r.electorate).filter(Boolean))]
  const house = nowHouses.length ? (nowHouses.length === 1 ? nowHouses[0].house : '') : p.chambers.length === 1 ? chamberLabel(p.chambers[0]) : ''
  // A member of a house whose term has ended is named as its member until then, never as a sitting one.
  const term = opts.ended?.member
  const word = opts.ended ? '' : p.current && seats.length ? (house === 'Senate' ? 'Senator for ' : /council/i.test(house) ? 'MLC for ' : /representatives|assembly/i.test(house) ? 'Member for ' : '') : ''
  const parts = [
    opts.party ? partyLabelHTML(opts.party, {full: true}) : '',
    term ? `<span>${escapeHtml(`${term.role} ${term.until.phrase}`)}</span>` : opts.ended?.former ? `<span>${escapeHtml(opts.ended.former)}</span>` : seats.length ? `<span>${escapeHtml(word + seats.join(', '))}</span>` : '',
    // Each house with its parliament as one part, as the app writes them.
    ...held.rows.filter(r => r.status === 'current' || r.status === '').map(r => `<span>${escapeHtml(r.label)}</span>`),
    // A parliament with no house shown, unless the seat already names it (a senator's state).
    ...held.parliamentsOnly.filter(label => !seats.includes(label)).map(label => `<span>${escapeHtml(label)}</span>`),
    ...[...earlierSeats(p), ...held.rows.filter(r => r.status === 'former').map(r => r.label)].map(label => `<span>formerly ${escapeHtml(label)}</span>`),
  ].filter(Boolean)
  const tag = parts.map((part, i) => i ? `<span class="subject-tag-next">${part}</span>` : part).join('') || '<span>From the parliamentary record</span>'
  const head = `<div class="subject-head">${portrait}<h1>${escapeHtml(display)}</h1><p class="subject-tag">${tag}</p>${opts.source || ''}</div>`
  // Only a full introduction replaces the old summary. A related link
  // leaves the existing summary and metadata intact.
  const lead = profileLeadHTML(opts.lead || null, escapeHtml)
  return html.replace(/<section id="prerender" class="wrap"><h1>[\s\S]*?<\/h1>(<p>[\s\S]*?<\/p>)?/, (_, summary = '') => `<section id="prerender" class="wrap subject-person">${head}${opts.lead?.description ? '' : summary}${lead}${opts.blocks || ''}`)
}

/**
 * What a member's page draws between the name and the record, in the Worker's first paint and
 * in app.js openSubject's own markup: the head's source line, the ask block (with one question
 * pill's room held) and "Next in the record" with the member's latest votes on bills. The app
 * keeps these nodes when it takes the page over (app.js takeBootPerson), so they are painted
 * once, at their final height: the record under them never moves (CLS), and the latest vote,
 * often the largest text on the screen, is in the first paint (LCP). The source line's sheet
 * holds only the originals; the app redraws it in place, on the same one line, with its facts.
 * A scoped speaker's votes are not read here: their two rows are held for the app to fill.
 */
export function personBootBlocks(p: Pick<Person,'name'|'full'|'states'|'chambers'|'pid'>, opts: {party?: string; voteRows?: readonly object[]; seatPerson?: SeatMember | null; rosterSources?: readonly MemberRosterSource[]; rosterUpdated?: string; lead?: ProfileLead | null}): {source: string; blocks: string; lead?: ProfileLead | null} {
  const {seatPerson} = opts
  const source = sourceLineHTML({
    updated: seatPerson?.electorates?.find(e => e.current)?.as_of || opts.rosterUpdated || '',
    dateLabel: 'As at',
    source: 'Parliamentary roster',
    originals: [
      ...memberRosterSources(p, seatPerson, opts.rosterSources),
      opts.lead?.description ? {label: opts.lead.label, href: opts.lead.href}
      : p.states?.includes('federal') ? {label: 'Parliamentary profile', href: `https://www.aph.gov.au/Senators_and_Members/Parliamentarian_Search_Results?q=${encodeURIComponent(p.name)}`} : null,
      ...profileAffiliations(p).map((r: {source_url?: string; jurisdictionLabel?: string}) => r.source_url ? {label: `${r.jurisdictionLabel} service record`, href: r.source_url} : null),
    ].filter((o): o is {label: string; href: string} => Boolean(o)),
  })
  const promptName = p.full || p.name
  const ask = askBlockHTML({name: promptName, pageType: 'person', seed: `What has ${promptName} said in parliament?`, held: 1})
  const next = nextStepsHTML(memberNextSteps({seats: memberSeats(seatPerson), party: opts.party ? {name: opts.party, href: partyUrl(opts.party)} : null}), {
    pageType: 'person', id: 'person-next', reserve: 2,
    fill: opts.voteRows ? memberVoteSteps(opts.voteRows) : null, empty: 'No votes on bills in the record for this member.',
  })
  return {source, blocks: ask + next, lead: opts.lead}
}

/**
 * The homepage map card before its script draws the map, and for a reader
 * without one: the federal map's receipts in the /money answer's own figures
 * (receiptHeadline), its scope line, and a link, never the whole money answer
 * clipped mid-sentence. A file without typed cells gets the plain sentence.
 */
export function homeMapFallbackHTML(graph: unknown): string {
  const head = receiptHeadline(graph)
  const lines = head.typed && head.total > 0
    ? `<p>${escapeHtml(shortMoney(head.total))} in receipts from ${count(head.sources)} sources to ${count(head.parties)} parties.</p><p class="hp-map-scope">${escapeHtml(head.scope)}. Totals are on the map, which shows only the largest donors.</p>`
    : '<p>Disclosed funding between donors and parties, from federal returns.</p>'
  return `<div id="prerender-money" class="hp-map-fallback">${lines}<p><a href="/money">Open the money map</a></p></div>`
}

/**
 * Whose returns the federal map draws and the years they span, by the same
 * rule as its figures (receiptHeadline: the typed cells' first and last
 * financial years, written as receiptScopeLabel writes them). /map's intro
 * carries this in place of a fixed "1998-2026"; no span when the file has no
 * typed cells.
 */
export function mapSpanPhrase(graph: unknown): string {
  const {firstYear, lastYear} = receiptHeadline(graph)
  const fy = financialYear
  if (firstYear == null || lastYear == null) return 'AEC returns'
  return firstYear === lastYear ? `AEC returns, ${fy(firstYear)}` : `AEC returns, ${fy(firstYear)} to ${fy(lastYear)}`
}

/**
 * The span in the homepage map card's lede ("Disclosed funding between donors
 * and parties, 1998–99 to 2024–25"), by the rule the card's headline and scope
 * line use (receiptHeadline), not the file's wider coverage. Null when the file
 * has no typed cells; the page then keeps its own "from federal returns".
 */
export function homeMapSpan(graph: unknown): string | null {
  const {firstYear, lastYear} = receiptHeadline(graph)
  if (firstYear == null || lastYear == null) return null
  const fy = financialYear
  return firstYear === lastYear ? fy(firstYear) : `${fy(firstYear)} to ${fy(lastYear)}`
}

/**
 * Who the federal map draws, counted from the file itself: every donor node,
 * and, where the export says how it chose them (meta.donor_nodes_by_total,
 * meta.donors_via_public_money, meta.public_money_floor), the two groups.
 * /map's intro carries this in place of a fixed "top 250".
 */
export function mapDonorsPhrase(graph: {nodes?: {kind?: string; via?: string; publicMoney?: number}[]; meta?: Record<string, unknown>} | null | undefined): string {
  const donors = (graph?.nodes || []).filter(n => n.kind === 'donor').length
  if (!donors) return 'the largest disclosed donors'
  const top = graph?.meta?.donor_nodes_by_total, extra = graph?.meta?.donors_via_public_money, floor = graph?.meta?.public_money_floor
  // Keep genuine receipt profiles available when a corrected grant link takes
  // a previously selected donor below the cut-off for the next map release.
  if (typeof top === 'number' && typeof extra === 'number' && extra > 0 && top + extra === donors && typeof floor === 'number' && floor > 0) {
    if (graph?.nodes?.some(n => n.via === 'public_money' && (n.publicMoney ?? 0) < floor))
      return `${count(donors)} donors (the ${count(top)} largest by lifetime total and ${count(extra)} others selected for Commonwealth contracts and grants)`
    return `${count(donors)} donors (the ${count(top)} largest by lifetime total, and ${count(extra)} more holding ${currency(floor)} or more in Commonwealth contracts and grants)`
  }
  return `${count(donors)} donors`
}

/** The roster row a bill's printed sponsor opens: public/sponsor-person.js, never a surname print. */
export function sponsorFor(b: Bill, people: Person[]): Person | null {
  return b.sponsor ? sponsorPerson(b.sponsor, b.sponsor_person_id, people) : null
}
const STAGE_LABELS: Record<string,string> = {introduced:'Introduced',second_reading:'Second reading',third_reading:'Third reading',passed_one_house:'Passed one house',passed_both:'Passed both houses',assented:'Assented',withdrawn:'Withdrawn',lapsed:'Lapsed',negatived:'Not agreed'}
/** Recorded stages as shown: the source's own wording where the export kept it
 * (bills-005), a negatived question marked as not agreed (bills-004), and rows that
 * would read identically shown once. */
export function billStageLines(rows: NonNullable<Bill['key_dates']>) {
  const seen = new Set<string>()
  return rows.flatMap(d=>{
    // The register's "negatived" is the site's "not agreed" (one outcome vocabulary, public/app.js BILL_OUTCOMES).
    let label = (d.event_raw || STAGE_LABELS[d.stage] || human(d.stage)).replace(/\bnegatived\b/gi, w => w[0] === 'N' ? 'Not agreed' : 'not agreed')
    if (d.negatived && !/not agreed/i.test(label)) label += ' (not agreed)'
    const line = {label, date: d.date, house: d.house, url: d.url}
    const id = JSON.stringify([line.label, line.date, line.house, line.url])
    if (seen.has(id)) return []
    seen.add(id)
    return [line]
  })
}
export function renderBillAnswer(b: Bill, people: Person[], slugs: Map<string,string>, related: Bill[] = [], tableQuery: Query = {}, proceduralQuery: Query = {}): RenderedContent {
  const title = b.short_title || b.title
  const sponsor = sponsorFor(b,people)
  // Only the party the export recorded for the sponsor on the day (bills-001):
  // the roster's current party is not evidence for an earlier bill.
  const party = b.sponsor_party && sponsorParties.includes(b.sponsor_party) ? b.sponsor_party : null
  // A private member's "(s) ..." sponsor print is not a portfolio (bills-007).
  const portfolio = b.portfolio && !/^\s*\(s\)/.test(b.portfolio) ? b.portfolio : ''
  const description = `${billStatusText(b, 'Status not recorded')}${b.status_as_of ? `, as at ${b.status_as_of}` : ''}. ${portfolio ? `${portfolio} portfolio.` : ''}`
  const coSponsors = (b.sponsors || []).slice(1).map(s=>{
    const person = sponsorPerson(s.name, s.person_id ?? undefined, people) as Person | null
    return (person ? link(personHref(person,slugs),person.name) : escapeHtml(s.name)) + (s.party && sponsorParties.includes(s.party) ? ` (${escapeHtml(s.party)})` : '')
  })
  let body = `<dl><dt>Sponsor</dt><dd>${sponsor ? link(personHref(sponsor,slugs),sponsor.name) : escapeHtml(b.sponsor || 'Not recorded')}</dd>${party ? `<dt>Sponsor's recorded party</dt><dd>${link(partyUrl(party),party)}</dd>` : ''}${coSponsors.length ? `<dt>Co-sponsors</dt><dd>${coSponsors.join(', ')}</dd>` : ''}<dt>Portfolio</dt><dd>${escapeHtml(portfolio || 'Not recorded')}</dd></dl>`
  const stages = billStageLines(b.key_dates || []).map(d=>`<li>${escapeHtml(d.label)} — ${escapeHtml(d.date)} (${escapeHtml(chamber(d.house))})${original(d.url)}</li>`)
  if (stages.length) body += `<h2>Recorded stages</h2><ul>${stages.join('')}</ul>`
  const divisions = b.divisions || []
  const divisionSlot = '<!--bill-divisions-->'
  body += divisionSlot

  if (b.summary) body += `<h2>Plain-language summary</h2><p>${machineLabelHTML({pill:true,notRecord:true})} ${b.summary.as_of ? `As at ${escapeHtml(b.summary.as_of)}` : 'Date not recorded'}.</p>${(b.summary.sentences || []).slice(0,10).map(s=>`<p>${escapeHtml(s)}</p>`).join('')}<ul>${(b.summary.changes || []).slice(0,10).map(s=>`<li>${escapeHtml(s)}</li>`).join('')}</ul>${b.summary.affected ? `<p>${escapeHtml(b.summary.affected)}</p>` : ''}${machineNoticeHTML()}`
  const version = b.summary?.source_version
  const originalText = version && b.sources?.find(s => s.kind === 'text' && s.url.includes(`/${version}/`))
  if (originalText && b.summary?.describes_version) {
    body += `<p>${link(originalText.url, `Read the bill ${b.summary.describes_version} on ParlInfo`)}</p>`
  }
  const sameSponsor = related.filter(r=>r.key!==b.key && !!b.sponsor && fold(r.sponsor || '')===fold(b.sponsor)).slice(0,20)
  const samePortfolio = related.filter(r=>r.key!==b.key && !!b.portfolio && fold(r.portfolio || '')===fold(b.portfolio)).slice(0,20)
  for(const [label,rows] of [['Other bills from this sponsor',sameSponsor],['Other bills in this portfolio',samePortfolio]] as const) {
    if (rows.length) body += `<h2>${label}</h2><ul>${rows.map(r=>`<li>${link(`/bill/${r.key}`,r.short_title || r.title)} — introduced ${escapeHtml(r.introduced || 'date not recorded')}, ${escapeHtml(billStatusText(r, 'status not recorded'))}</li>`).join('')}</ul>`
  }
  body += `<p>Stage dates describe the parliamentary progress recorded by the source. They do not establish when provisions commence. A bill before parliament is a proposal; its text can change before passage. Division totals describe the recorded question on that date. A procedural vote does not establish support for the bill. Check the official bill text and explanatory memorandum for the wording.</p><p>${link(`/bills/${b.key}.json`,'Bill data export')} · ${link('/bills','Browse bills')} · ${link('/ask','Ask about the parliamentary record')} · ${link('/methods','Sources and methods')}</p>`
  body += `<h2>Sources</h2>${(b.sources || []).map(s=>`<p>${escapeHtml(human(s.kind))}</p>${original(s.url)}`).join('')}`
  const block = () => divisions.length ? billDivisionTablesHTML(divisions,b.division_titles,tableQuery,'-ssr',proceduralQuery) : '<h2>Divisions</h2><p>No divisions recorded. Most questions are decided on the voices; this does not establish that a bill was unopposed.</p>'
  const output = () => answerBlock(title,description,body.replace(divisionSlot,block()))
  return {html:output()}
}
export const internalLinkCount = (html: string) => (html.match(/<a\b[^>]*href="(?:\/(?!\/)|https:\/\/opax\.com\.au\/)/g) || []).length
function divisionVotes(d: Division, people: Person[], slugs: Map<string,string>, full=true, partyLinks=true): string {
  const members=d.members || []
  const parties=d.party_tallies || [...new Set(members.filter(m=>m.party).map(m=>m.party!))].map(party=>({party,votes:Object.fromEntries([...new Set(members.filter(m=>m.party===party).map(m=>m.vote))].map(vote=>[vote,members.filter(m=>m.party===party && m.vote===vote).length]))}))
  const ayes=d.recorded_ayes ?? members.filter(m=>m.vote==='aye').length, noes=d.recorded_noes ?? members.filter(m=>m.vote==='no').length
  if(!members.length && !parties.length) return '<p>No per-member votes or party tallies here. See the original division record.</p>'
  // Rows the division source lists without a party can take one from a dated roster, and a source label
  // that dated records contradict for this date is replaced, or held back when they are unclear (scripts/vote_parties.py).
  const fromRoster=members.filter(m=>m.party && m.party_source && !m.party_source.source_party).length
  const corrected=members.filter(m=>m.party && m.party_source?.source_party).length
  const withheld=members.filter(m=>!m.party && m.party_withheld).length
  const missing=d.unknown_party_count ?? members.filter(m=>!m.party).length
  const tallied=parties.reduce((n,{votes})=>n+Object.values(votes).reduce((a,b)=>a+b,0),0)
  const listed=members.length || tallied+missing
  const labelled=listed-missing
  const plural=(n: number)=>`${count(n)} ${n===1 ? 'member' : 'members'}`
  // The division source can give a senator's later party on every date. Federal Senate labels are checked
  // against the Parliamentary Handbook's dated party records inside their dated range (_meta.party_dated). A
  // Senate page without that mark (outside the range, or with a label no dated record checks: a senator whose
  // only record is undated and names another party, or a reviewed hold) says its labels are the source's.
  const senate=d.house==='senate' && (d.jurisdiction ?? 'federal')==='federal' && !d._meta?.party_dated
  const senateNote=' These are the division source’s labels and can show a senator’s later party rather than the one held on this date, because the dated Senate party records held do not cover this date.'
  const house=d.house==='representatives' && (d.jurisdiction ?? 'federal')==='federal'
  const houseNote=' Where dated service records cover a member, the affiliation shown is the one held on the division date. Other labels come from the division source and can show a member’s later party.'
  const origin=!fromRoster ? (senate || house ? `Party labels are those given in the division record.${senate ? senateNote : houseNote}` : 'Party labels are those recorded for this division, rather than current affiliations.')
    : fromRoster>=labelled ? 'The division record gives no parties. Each label here is the one a dated parliamentary roster records for that member on this date.'
    : `Party labels are those recorded for this division, except for ${plural(fromRoster)} the division record lists without a party: their labels are the ones a dated parliamentary roster records for them on this date.${senate ? senateNote.replace(' These are', ' The others are') : house ? houseNote : ''}`
  const correctedNote=corrected ? ` For ${plural(corrected)}, the division record gives a party not held on this date; the label shown is the party dated service records give for this date.` : ''
  const heldNote=withheld ? ` For ${count(withheld)} of them, the division record gives a party that dated records leave unclear for this date, so it is not shown.` : ''
  const countNote=ayes!==d.ayes || noes!==d.noes
    ? `${d._meta?.member_coverage==='partial' ? '' : ' The member list is partial.'} The list names ${ayes} ayes and ${noes} noes. The tally above gives the source totals.`
    : ''
  let html=`<h3>How each party voted</h3><p>${origin}${correctedNote}${countNote}</p>`
  // Said before the lines when they describe a minority of the members, so a short list is not read as the whole vote.
  const minority=parties.length>0 && missing>0 && labelled*2<listed
  if(minority) html+=`<p>These party lines cover only ${count(labelled)} of the ${plural(listed)} listed. No party is recorded for the other ${count(missing)} on this date.${heldNote}</p>`
  html+=parties.length ? `<ul>${parties.map(({party,votes})=>`<li>${partyLinks ? link(partyUrl(party),party) : escapeHtml(party)}: ${Object.entries(votes).map(([vote,n])=>`${human(vote)} ${n}`).join(', ')}</li>`).join('')}</ul>` : ''
  if(!parties.length && !missing) html+='<p>Party affiliation on the division date is not recorded in the member export.</p>'
  // Said in words, never as a party line: an "Unknown" total would read as a party.
  if(missing && !minority) html+=`<p>${parties.length ? `No party is recorded for ${plural(missing)} on this date; they are not counted in any party line above.` : `No party is recorded for any of the ${plural(missing)} on this date.`}${heldNote}</p>`
  // The same rule and words as Ask and the browser page (public/division-against-party.js); nothing when nobody did.
  const against=votedAgainstParty(d)
  if(against) html+=`<h3>${escapeHtml(against.title)}</h3>${votedAgainstPartyHTML(against,personUrl)}`
  if(full) for(const side of [...new Set(members.map(m=>m.vote))]) {
    const list=members.filter(m=>m.vote===side)
    const tally=(side==='aye' ? d.ayes : side==='no' ? d.noes : list.length) ?? list.length
    const count=list.length===tally ? list.length.toLocaleString('en-AU') : `${list.length.toLocaleString('en-AU')} named (tally ${tally.toLocaleString('en-AU')})`
    const rows=list.map(m=>{
      const href=personUrl(m.name)
      const name=href==='/subject/person' ? escapeHtml(m.name) : link(href,m.name)
      return `<li>${name}${m.party ? ` (${escapeHtml(m.party)})` : ''} · ${escapeHtml(side)}</li>`
    })
    html+=`<h3>${side==='aye' ? 'Ayes' : side==='no' ? 'Noes' : human(side)} ${count}</h3><ul>${rows.join('')}</ul>`
  }
  return html
}

export function renderDivisionAnswer(d: Division, people: Person[], slugs: Map<string,string>, sittingPath = ''): RenderedContent {
  const title = divisionPlain(d.name || d.question || 'Parliamentary division').split(/(?<=[.!?])\s/)[0]
  const description = `${chamber(d.house)}, ${d.date || 'Date not recorded'}. ${d.result || d.outcome || 'Result not recorded'}: ayes ${d.ayes ?? 'not recorded'}, noes ${d.noes ?? 'not recorded'}.`
  const reading = divisionReading(d, title)
  const records = [reading.reference, d.source_url || d.url ? link(d.source_url || d.url || '', 'View original', 'noopener noreferrer') : '',
    sittingPath ? link(sittingPath, 'View sitting week') : ''].filter(Boolean)
  let body = `${records.length ? '<p>' + records.join(' · ') + '</p>' : ''}<h2>${reading.heading}</h2><div class="division-markdown">${reading.html}</div><h2>How each member voted</h2>`
  body += divisionVotes(d,people,slugs)
  body += `<h2>Related bills</h2><ul>${(d.bills || []).map(b=>`<li>${link(`/bill/${b.key}`,b.title)}</li>`).join('')}</ul><p>Only formal divisions leave a per-member record. A procedural vote is not necessarily a vote for or against a bill.</p>`
  return {html:answerBlock(title,description,body),description}
}


export async function renderDirectory(dir: string, url: URL, read: ReadAsset, people: Person[], slugs: Map<string,string>, topics: Record<string,string>): Promise<RenderedContent | null> {
  if (dir==='person') {
    const [seats, lists] = await Promise.all([
      optional<{index_url: string}>(read,'/electorates/manifest.json').then(m => m ? optional<{electorates: Seat[]}>(read,m.index_url) : null).then(r => r?.electorates),
      optional<{observations: RosterListObservation[]}>(read,ROSTER_LIST_PARTIES_PATH).then(r => r?.observations),
    ])
    // Match buildPeopleDirectory, including surname tie breaks across a page boundary.
    const sortName = (p: Person) => {
      const name = p.name.toLowerCase()
      return `${name.split(' ').pop()} ${name}`
    }
    const ordered = people.slice().sort((a,b) => (b.speeches || 0) - (a.speeches || 0) || sortName(a).localeCompare(sortName(b)))
    return paginate(url,ordered.map(p=>({href:personHref(p,slugs),label:p.name,detail:partyLine(p,seats,lists)})),'Parliamentarians','Parliamentarians in the parliamentary record, with speeches, votes and declared interests.')
  }
  if (dir==='topic') return paginate(url,Object.entries(topics).map(([slug,name])=>({href:`/subject/topic/${slug}`,label:name})),'Topics','Browse topics in the parliamentary record.')
  if (dir==='electorate') {
    const manifest = await read<{index_url: string}>('/electorates/manifest.json')
    const data = await read<{electorates:Seat[]}>(manifest.index_url)
    const vic = url.searchParams.get('jur') === 'vic'
    const ordered = data.electorates.filter(e => !vic || e.jurisdiction === 'vic').sort((a,b) => a.name.localeCompare(b.name))
    const content = paginate(url,ordered.map(e=>({href:e.url,label:e.name,detail:chamber(e.chamber)})),'Electorates',vic ? 'Victorian districts and regions, recorded representation and dated sources.' : 'Electorates, recorded representation and dated sources.')
    const finder = vic ? link(VIC_RESULTS, 'Official 2026 results from the Victorian Electoral Commission', 'noreferrer')
      : link('https://electorate.aec.gov.au/', 'Find your federal electorate by suburb or postcode at the AEC', 'noreferrer')
    content.html = content.html.replace('</h1>',`</h1><p>${finder}</p>`)
    return content
  }
  if (dir==='bills') {
    const data = await read<{bills:Bill[]}>('/bills/index.json')
    const hubs = await read<{weeks:{start:string;end:string}[]}>('/hubs/index.json')
    const content = paginate(url,data.bills.map(b=>({href:`/bill/${b.key}`,label:b.short_title || b.title,detail:billStatusText(b, '')})),'Bills','Australian parliamentary bills: recorded stages, sponsors, divisions and machine-written summaries where available.')
    const week = sittingWeekLink(hubs.weeks, sydneyDay())
    content.html = content.html.replace('</h1>',`</h1><p>${link(week.href,week.label)}</p>`)
    return content
  }
  if (dir==='grants') {
    const jurisdictions = url.searchParams.get('jur') === 'qld' ? ['qld'] : url.searchParams.get('jur') === 'federal' ? ['federal'] : ['federal','qld']
    const rows = (await Promise.all(jurisdictions.map(async jur=>{
      const data = await read<{recipients:{id:string;n:string;t:number;c:number}[]}>(`/graph/grants.${jur}.json`)
      return data.recipients.filter(r=>r.id && !r.id.startsWith('person:')).map(r=>({href:`/money/grants/${jur}/recipient/${encodeURIComponent(r.id)}`,label:r.n,detail:`${jur}, ${count(r.c)} awards, ${currency(r.t)} awarded value`}))
    }))).flat()
    return paginate(url,rows,'Grant recipients','Published grants by recipient. Awarded values are commitments, not payments. Source: GrantConnect and Queensland published grant records.')
  }
  if (dir==='party') {
    const pages = await readPartyPages(read)
    return paginate(url,pages.map(p=>({href:p.href,label:p.name,detail:partyPageCoverage(p)})),'Parties and independents','Party affiliations in the parliamentary and political receipts records. Coverage differs by affiliation.')
  }
  if (dir==='donor') {
    const rows = await read<{href:string; label:string; detail?:string}[]>('/graph/receipt-directory.json')
    return paginate(url,rows,'Receipt sources','Published political receipts from the AEC, ECQ, VEC and TEC. Federal and state returns remain separate. A source reference alone does not establish a donation.')
  }
  const sources: Record<string,[string,string,string]> = {supplier:['/suppliers.json','suppliers','Government suppliers'],agency:['/agencies.json','agencies','Government agencies'],campaigner:['/graph/campaigners.json','entities','Campaigners']}
  const source = sources[dir]
  if (source) {
    const data = await read<Record<string,{id?:string;name:string}[]>>(source[0])
    return paginate(url,(data[source[1]] || []).map(n=>({href:`/subject/${dir}/${encodeURIComponent(n.id || n.name)}`,label:n.name})),source[2],'Entries from published records, with original sources on each profile.')
  }
  return null
}

interface Contract { id: string; end_date?: string; procurement_method?: string; title?: string; description?: string; agency?: string; amount: number; start_date?: string; published?: string; url?: string; link_scope?: string }
interface SupplierProfile { id: string; name: string; abn?: string | null; total: number; count: number; agencies: {name:string;total:number;count:number}[]; contracts: Contract[] }
interface AgencyProfile { id: string; name: string; profile_path: string }
type AgencySupplier = AgencyTopRow
/** An agency's largest suppliers, largest first (stable), enough to fill "Other suppliers" after removing the page's own supplier. */
export type AgencyTopSuppliers = (path: string) => Promise<AgencySupplier[] | null>
export const agencyTopSuppliers = (read: ReadAsset): AgencyTopSuppliers => async path => {
  const data=await optional<{suppliers:AgencySupplier[]}>(read,path)
  return data ? agencyTopRows(data.suppliers) : null
}
type SupplierIndex = {meta:{generated_at:string;source:string};suppliers:{id:string;profile_path:string}[]}
/**
 * The supplier's index row with the index's date and source: its id's bucket of /suppliers.json
 * (public/supplier-row-buckets.js), or the whole index when the bucket is unreadable or lacks it.
 */
async function supplierIndexEntry(read: ReadAsset, id: string): Promise<{meta: SupplierIndex['meta']; row?: SupplierIndex['suppliers'][number]}> {
  if (SUPPLIER_ID_RE.test(id)) {
    const bucket=await optional<SupplierIndex>(read,supplierRowsPath(id))
    const row=bucket?.meta ? bucket.suppliers?.find(s=>s.id===id) : undefined
    if(row) return {meta:bucket!.meta,row}
  }
  const index=await read<SupplierIndex>('/suppliers.json')
  return {meta:index.meta,row:index.suppliers.find(s=>s.id===id)}
}
export async function renderSupplierAnswer(id: string, read: ReadAsset, params = new URLSearchParams(), topSuppliers: AgencyTopSuppliers = agencyTopSuppliers(read)): Promise<RenderedContent | null> {
  const [{meta:indexMeta,row},agencies] = await Promise.all([
    supplierIndexEntry(read,id),
    read<{agencies:AgencyProfile[]}>('/agencies.json'),
  ])
  if(!row) return null
  const profile=(await read<{profiles:Record<string,SupplierProfile>}>(row.profile_path)).profiles[id]
  if(!profile) return null
  const single = profile.count === 1 ? profile.contracts[0] : undefined
  const lead = single?.agency || (profile.agencies.length === 1 ? profile.agencies[0].name : '')
  const work = single?.title && single.title !== single.id ? single.title : ''
  const panel = panelProfile(profile)
  const description = panel ? `${lead} reports one Commonwealth contract, ${panel.id}, with a panel estimate of ${currency(profile.total)} for ${panel.name}.` : single
    ? `AusTender lists one Commonwealth contract for ${profile.name} worth ${currency(profile.total)}${lead ? ' with ' + lead : ''}.${work ? ' ' + work : ''}`
    : `AusTender lists ${count(profile.count)} Commonwealth ${profile.count === 1 ? 'contract' : 'contracts'} for ${profile.name} worth ${currency(profile.total)}${lead ? ' with ' + lead : profile.agencies.length ? ' across ' + count(profile.agencies.length) + ' agencies' : ''}. See the awards and AusTender notices.`
  const notice = supplierNoticeHTML(profile.contracts, publicContractQuery(params).q) || (panel && supplierNoticeHTML(profile.contracts, panel.id))
  const identity = profile.abn ? 'ABN ' + escapeHtml(profile.abn) : 'No ABN recorded'
  let body=`<p>${identity}</p>${notice || supplierEvidence(profile.contracts)}<p>Updated ${escapeHtml(indexMeta.generated_at.slice(0,10))}. Source: ${escapeHtml(indexMeta.source)}. Award values are not expenditure. One contract is counted at its latest recorded notice value; amendments are not added together. Coverage is limited to the available notices.</p><h2>Agencies contracted</h2><ul>`
  const matches=profile.agencies.map(a=>({a,record:agencies.agencies.find(r=>r.name===a.name)}))
  body+=matches.map(({a,record})=>`<li>${record ? link(`/subject/agency/${record.id}`,a.name) : escapeHtml(a.name)} — ${count(a.count)} ${a.count===1?"contract":"contracts"}, ${currency(a.total)}</li>`).join('')+'</ul>'
  if (single) {
    const context = [single.description && single.description !== work ? single.description : '', single.procurement_method && 'Procurement method recorded as ' + single.procurement_method,
      single.start_date && 'Start date ' + shortDate(single.start_date), single.end_date && 'End date ' + shortDate(single.end_date)].filter(Boolean)
    if (context.length) body += '<h2>What the agency bought</h2><p>' + context.map(v=>escapeHtml(v)).join(' · ') + '</p>'
  }
  body+=supplierContractsHTML(profile.contracts as unknown as Record<string, unknown>[],id,params)+'<details><summary>Notice details for the largest awards</summary><ol>'
  body+=[...profile.contracts].sort((a,b)=>b.amount-a.amount).slice(0,10).map(c=>{
    const agency=agencies.agencies.find(a=>a.name===c.agency)
    const notice=c.link_scope==='source_register' ? `https://www.tenders.gov.au/Search/KeywordSearch?keyword=${encodeURIComponent(c.id)}` : c.url
    return `<li>${escapeHtml(c.title || c.id)}${c.description ? ` — ${escapeHtml(c.description)}` : ''}. ${currency(c.amount)}. Start date: ${escapeHtml(c.start_date || 'Not recorded')}. Published: ${escapeHtml(c.published || 'Not recorded')}. Agency: ${agency ? link(`/subject/agency/${agency.id}`,agency.name) : escapeHtml(c.agency || 'Not recorded')}. ${notice ? link(notice,`AusTender notice ${c.id}`,'noopener noreferrer') : escapeHtml(c.id)}.</li>`
  }).join('')+'</ol></details><h2>Other suppliers to these agencies</h2>'
  for(const {a,record} of matches.slice(0,10)) {
    if(!record) continue
    const rows=((await topSuppliers(record.profile_path)) || []).filter(s=>s.id!==id).slice(0,10)
    body+=`<h3>${escapeHtml(a.name)}</h3><ul>${rows.map(s=>`<li>${link(`/subject/supplier/${s.id}`,panelProfile(s)?.label || s.name)} — ${currency(s.total)} in recorded awards from this agency</li>`).join('')}</ul>`
  }
  body+=`<p>An association does not prove influence.</p><p>${link('/subject/supplier','Browse suppliers')} · ${link('/methods','Sources and methods')}</p>`
  return {html:answerBlock(profile.name,description,body),description}
}

/** No map boot state is exposed to crawlers. Totals retain separate jurisdictions. */
export async function renderMoneyAnswer(title: string, read: ReadAsset): Promise<RenderedContent> {
  let body='<p>Published political receipts, Commonwealth contracts and grant awards are separate records. Award values are not verified expenditure, and an association does not prove influence.</p>'
  for(const [path,label] of [['/graph/money.json','Federal'],['/graph/money.qld.json','Queensland'],['/graph/money.vic.json','Victoria']]) {
    // Each flow read through its typed cells (each receipt once, from the party's own return),
    // as on the donor and party pages; the state graphs have none and keep their record figures.
    const graph=receiptGraph(await read<MoneyGraph & {meta:{generated:string}}>(path))
    const parties=graph.nodes.filter(n=>n.kind==='party')
    // The map's receipts by the shared rule (money-explain.js receiptHeadline over
    // receiptGraph): each receipt once, from the party's own return, every type;
    // no contracts, grants or other flows. The homepage card states the same line.
    const head=receiptHeadline(graph)
    body+=`<h2>${label} disclosed receipts</h2><p>${currency(head.total)} from ${count(head.sources)} receipt sources, across ${count(head.pairs)} source-to-party totals on the map, which shows only the largest donors. ${parties.length} parties.${head.scope ? ` ${escapeHtml(head.scope)}.` : ''} Updated ${escapeHtml(graph.meta.generated)}. Coverage: ${escapeHtml(fy(graph.meta.coverage || 'See the source'))}. Source: ${escapeHtml(graph.meta.sourceShort || graph.meta.source || label)}.</p><ul>${parties.map(p=>`<li>${link(partyUrl(p.label),p.label)}</li>`).join('')}</ul><p>${link(path,`${label} map data export`)}</p>`
  }
  // The index's meta from its own small file (public/supplier-row-buckets.js), else the 7.6 MB index.
  type SuppliersMeta = {meta:{generated_at:string;total:number;contract_count:number;source:string;published_from:string;published_to:string}}
  const small=await optional<SuppliersMeta>(read,SUPPLIERS_META_PATH)
  const suppliers=small?.meta ? small : await read<SuppliersMeta>('/suppliers.json')
  const m=suppliers.meta
  body+=`<h2>Commonwealth contracts</h2><p>${currency(m.total)} in recorded awards across ${count(m.contract_count)} contracts. Notices published ${escapeHtml(m.published_from)} to ${escapeHtml(m.published_to)}. Exported ${escapeHtml(m.generated_at.slice(0,10))}. Source: ${escapeHtml(m.source)}.</p><p>${link('/subject/supplier','Government suppliers')} · ${link('/subject/agency','Government agencies')} · ${link('/money/grants','Grant records')} · ${link('/ask','Ask about the record')} · ${link('/methods','Sources and methods')}</p>`
  return {html:answerBlock(title,'Public disclosure records, dated totals and original sources. Federal and state returns are never summed.',body)}
}
