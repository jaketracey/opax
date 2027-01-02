import { VIC_ELECTION_POLLS_CLOSE, vicAssemblyEnded, vicCouncilEnded } from './vic-election.js?v=7e7ebc4ef3';
import { personUrl, partyUrl } from './canonical-urls.js?v=3248d0175f';
/* Electorate reference pages. Independently loadable; no funding-data dependency. */
import { shortDate } from './format.js';
import { renderNotFound } from './not-found.js';
// "Next in the record" (next-steps.js) is optional: asked for as the page loads, and the page is whole without it.
let nextSteps = null;
export const nextStepsReady = import('./next-steps.js?v=50cdde99ec').then((module) => { nextSteps = module; }, () => {});
import { PARTY_MAP, partyLabelHTML, statusLabelHTML, sourceLineHTML } from './labels.js?v=3d4c26573f';
import { pageMenuHTML as moreMenuHTML } from './page-actions-menu.js?v=8640c3d1ca';
// The person page reads its verified-roster and dated official-list party fallbacks through this module (roster-party.js).
export { rosterSeatParty, rosterListParty, rosterProfileParty, formerReferencePeople } from './roster-party.js';
import { VIC_RESULTS, VIC_DECLARATIONS, declarationFor, declarationBody, electorateTitle, vicSeatEnded, vicSeatVacantAtExpiry, vicVacantSentence, vicTermEnd, vicFormerRole, vicExpiredPhrase } from './vic-term.js?v=03fb2d3584';
// A vacancy recorded in the release itself, and its last member, are read and worded in one module.
import { seatVacancy, vacatedSeat, lastMemberText, servedText } from './seat-vacancy.js';
export { seatVacancy, vacatedSeat };
export const JURISDICTIONS = { federal: 'Federal', nsw: 'New South Wales', vic: 'Victoria', qld: 'Queensland', sa: 'South Australia', wa: 'Western Australia', tas: 'Tasmania', nt: 'Northern Territory', act: 'Australian Capital Territory' };
// The seat map, the person lookup and a member's seat rows are shared with the Worker's first paint of a member.
import { CHAMBERS, findPerson, memberRosterSources, memberSeats, rosterCountNote } from './member-seats.js?v=2bef02ff0c';
export { CHAMBERS, findPerson, memberRosterSources, memberSeats };
export const escapeHTML = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const esc = escapeHTML;
const number = (n) => Number(n).toLocaleString('en-AU', { maximumFractionDigits: 1 });
const date = (s) => s ? shortDate(s) : 'Unknown';
const personURL = (p) => personUrl(p.name);
/** A roster name as a reader sees it: some service records set the whole name
 *  or the surname in capitals ("LEO McLEAY"). Mc/Mac/O' keep their own shape. */
export const displayName = (name) => String(name ?? '').replace(/\b(Mc|Mac|O['’])?([A-Z])([A-Z]+)\b/g, (_, pre = '', first, rest) => `${pre}${first}${rest.toLowerCase()}`);
const sourceURL = (s) => /^https?:\/\//.test(s || '') ? s : null;
let manifestPromise, indexPromise, peoplePromise;
const json = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`Reference data unavailable (${r.status})`); return r.json(); };
export function loadManifest() { return manifestPromise ??= json('/electorates/manifest.json').catch((e) => { manifestPromise = null; throw e; }); }
export function loadIndex() { return indexPromise ??= loadManifest().then((m) => json(m.index_url)).catch((e) => { indexPromise = null; throw e; }); }
export function loadPeople() { return peoplePromise ??= loadManifest().then((m) => json(m.people_url)).catch((e) => { peoplePromise = null; throw e; }); }
export function validDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s; }
export function representationAt(detail, on) {
  if (!validDate(on)) return { status: 'unknown', members: [] };
  const rosters = (detail.rosters || []).filter((r) => r.as_of === on).sort((a, b) => (b.priority || 0) - (a.priority || 0));
  if (rosters.length) return { status: rosters[0].complete ? 'verified' : 'partial', members: rosters[0].members, as_of: on };
  const terms = (detail.terms || []).filter((t) => t.start_precision === 'day' && t.start && t.start <= on &&
    ((t.end_precision === 'day' && t.end && on < t.end) || (t.end_precision === 'open' && t.observed_through && on <= t.observed_through)));
  const members = terms.map((t) => ({ ...t, party: t.party_periods?.find((p) => p.start && p.start <= on && (!p.end || on < p.end))?.party }));
  return { status: members.length ? (members.length > detail.capacity ? 'conflicting' : 'historical') : 'unknown', members, as_of: on };
}
// Recorded affiliations can be historical and can contain legacy labels.
// Only one match in the stated parliament/chamber may become a profile link.
export function recordedElectorate(representation, electorates) {
  const fold = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const stateCode = (value) => Object.entries(JURISDICTIONS).find(([code, label]) => code !== 'federal' && [fold(code), fold(label)].includes(fold(value)))?.[0];
  const r = representation;
  const state = r.state ? stateCode(r.state) : null;
  if (!r.jurisdiction || !r.chamber || (r.state && !state)) return null;
  let name = fold(r.electorate);
  if (r.chamber === 'senate') {
    const region = stateCode(r.electorate);
    if (region) name = fold(JURISDICTIONS[region]);
  } else if (r.chamber.endsWith('_lc')) {
    name = name.replace(/^legislative council district of /, '');
  }
  const matches = electorates.filter((e) => e.jurisdiction === r.jurisdiction && e.chamber === r.chamber &&
    (!state || e.state_code === state) && [e.name, ...(e.aliases || [])].some((alias) => fold(alias) === name));
  return matches.length === 1 ? matches[0] : null;
}
export function recordedRepresentationHTML(representation, electorates) {
  const entry = recordedElectorate(representation, electorates);
  const label = esc(representation.electorate);
  const name = entry ? `<a href="${esc(entry.url)}">${label}</a>` : label;
  // A statewide seat is the state itself ("New South Wales"): its code after it would say the state twice.
  const statewide = JURISDICTIONS[String(representation.state || '').toLowerCase()] === representation.electorate;
  return name + (representation.state && representation.chamber !== 'senate' && !statewide ? `, ${esc(representation.state)}` : '');
}
/** The person header's seat line for a member of a Victorian house whose term has ended, in the words the
 *  server's head prints: "Member for Richmond until the Assembly expired on 3 November", the seat linked. Once
 *  the new parliament's roster is in, a member it does not name is "former Member for Bendigo East".
 *  Empty for anyone a seat's row does not name (public/vic-term.js), who keeps the plain seat line. */
export function personTermLineHTML(person, electorates = []) {
  const row = person ? vicTermEnd(person, electorates)?.row : null;
  const former = row ? null : vicFormerRole(person, electorates);
  if (former) return former.word + (former.row?.url ? `<a href="${esc(former.row.url)}">${esc(former.seat)}</a>` : esc(former.seat));
  if (!row) return '';
  const seat = row.url ? `<a href="${esc(row.url)}">${esc(row.name)}</a>` : esc(row.name);
  return `Member for ${seat}${row.chamber === 'vic_lc' ? ' Region' : ''} ${esc(vicExpiredPhrase(row))}`;
}
export function personElectorateLinksHTML(person, representations = [], electorates = []) {
  const seats = person?.electorates || [];
  const current = seats.filter((e) => e.current);
  // The last member of a seat now recorded vacant: the seat with the dates of their service, never as its holder.
  const vacated = current.length ? null : vacatedSeat(person, electorates);
  if (vacated) return servedText(`<a href="${esc(vacated.url)}">${esc(vacated.name)}</a>`, vacated.start, vacated.end);
  if (seats.length) return (current.length ? current : seats).map((e) => `<a href="${esc(e.url)}">${esc(e.name)}</a>`).join(', ');
  return representations.map((r) => recordedRepresentationHTML(r, electorates)).join(', ');
}
export function personRepresentationRows(person, representations = [], electorates = []) {
  const seats = person?.electorates || [];
  const current = seats.filter((e) => e.current);
  const historical = seats.filter((e) => !e.current);
  const link = (e) => `<a href="${esc(e.url)}">${esc(e.name)}</a>`;
  const recorded = representations.filter((r) => !seats.some((e) => e.url === recordedElectorate(r, electorates)?.url));
  return [
    current.length && [current.length === 1 ? 'Electorate' : 'Electorates', current.map((e) =>
      `${link(e)}<small class="representation-note">Verified ${esc(date(e.as_of))}</small>`).join('<br>')],
    historical.length && ['Representation history', historical.map(link).join('<br>') + '<small class="representation-note">Historical service records</small>'],
    recorded.length && ['Recorded representation', recorded.map((r) => recordedRepresentationHTML(r, electorates)).join('<br>') + '<small class="representation-note">Roster affiliation; may include past seats.</small>'],
  ].filter(Boolean);
}
// The guide publishes the 2023 count for each current NSW Assembly district
// separately from the federal contest timelines in the electorate release.
function nswDistrictGuide(seat) {
  if (seat.jurisdiction !== 'nsw' || seat.chamber !== 'nsw_la' || seat.status !== 'current') return null;
  const district = /^nsw-nsw-la-nsw-([a-z0-9-]+)$/.exec(seat.slug)?.[1];
  return district ? `/nsw-election-2027/${district}` : null;
}
// Once the new parliament is on record, a missing or invalid declaration
// means the 2026 result is unavailable here. Never infer it from the roster.
function missingVicResult(seat, declaration) {
  return !declaration && seat.jurisdiction === 'vic' && seat.status === 'current' &&
    !seat.dissolved_for && validDate(seat.representation_as_of) && seat.representation_as_of > VIC_ELECTION_POLLS_CLOSE.slice(0, 10);
}
const vicResultsLink = `<a href="${VIC_RESULTS}" rel="noreferrer">Official 2026 results from the Victorian Electoral Commission</a>`;
// A native reload retries the separate file and keeps the live query and filters.
const retryVicResults = '<a href="" target="_self">Try again</a>';

export async function directorySpec({ photoUrlFor = () => null, partyChipHTML = (party) => esc(party) } = {}) {
  const [data, declarations] = await Promise.all([loadIndex(), json(VIC_DECLARATIONS).catch(() => null)]);
  const items = data.electorates.map(e => {
    const result = declarationFor(e, declarations);
    const elected = result && vicSeatEnded(e, data.electorates) ? result.members : null;
    const nswGuide = nswDistrictGuide(e);
    return { ...e, _sortName: e.name.toLowerCase(), elected, nswGuide, vicResult: result?.url, missingResult: missingVicResult(e, result),
      election_count: result || nswGuide ? Math.max(1, e.election_count) : e.election_count };
  });
  const missing = items.filter(e => e.missingResult);
  const parties = e => (e.elected || e.representatives).map(m => m.party);
  const choices = (field, labels = {}) => [...new Set(items.map((e) => e[field]).filter(Boolean))].sort().map((v) => [v, labels[v] || v]);
  return {
    title: 'Electorates', items,
    lede: ({ jur, state, chamber, status }) => {
      const incomplete = missing.some(e => (!jur || jur === e.jurisdiction) && (!state || state === e.state_code) &&
        (!chamber || chamber === e.chamber) && (!status || status === e.status));
      const intro = jur === 'vic' ? 'Search Victorian districts and regions by name or representative.'
        : 'Search by electorate or representative. <a href="https://electorate.aec.gov.au/" rel="noreferrer">Find your federal electorate by suburb or postcode at the AEC</a>';
      if (incomplete) return `${intro} The results filter skips Victorian seats whose 2026 results could not load. ${retryVicResults} · ${vicResultsLink}`;
      return jur === 'vic' ? `${intro} ${vicResultsLink}` : intro;
    },
    text: (e) => [e.name, e.jurisdiction, e.state_code, CHAMBERS[e.chamber], ...(e.aliases || []), ...(e.elected || e.representatives).flatMap(m => [m.person?.name || m.name, m.party])].join(' '),
    name: (e) => e.name, href: (e) => e.url, hint: (e) => `${JURISDICTIONS[e.jurisdiction]} · ${CHAMBERS[e.chamber] || e.chamber}`,
    filters: [
      { key: 'jur', label: 'Parliament', options: choices('jurisdiction', JURISDICTIONS), test: (e, v) => e.jurisdiction === v },
      { key: 'chamber', label: 'Chamber', options: choices('chamber', CHAMBERS), test: (e, v) => e.chamber === v },
      { key: 'state', label: 'State', options: choices('state_code', JURISDICTIONS), test: (e, v) => e.state_code === v },
      { key: 'status', label: 'Status', options: [['current', 'Current'], ['historical', 'Historical']], test: (e, v) => e.status === v },
      { key: 'party', label: 'Party at latest check', options: [...new Set(items.flatMap(parties).filter(Boolean))].sort().map((v) => [v, v]), test: (e, v) => parties(e).includes(v) },
      { key: 'results', label: 'With election results', check: true, test: (e) => e.election_count > 0 },
    ],
    sorts: [['name', 'Name A–Z', (a, b) => a.name.localeCompare(b.name)], ['elections', 'Most elections', (a, b) => b.election_count - a.election_count || a.name.localeCompare(b.name)]],
    row: (e) => {
      const holders = e.elected ? [] : e.representatives || [];
      const coverage = rosterCountNote(e.representation_status, e.representation_as_of, holders.length, e.capacity);
      const src = holders[0]?.person?.name ? photoUrlFor(holders[0].person.name) : null;
      const face = src ? `<span class="el-face"><img src="${esc(src)}" alt="" loading="lazy" width="36" height="36"></span>` : '<span class="el-face el-face-blank" aria-hidden="true"></span>';
      const resultLabel = e.nswGuide
        ? `<a href="${esc(e.nswGuide)}" aria-label="2023 election result for ${esc(e.name)}">2023 election result</a>`
        : e.vicResult ? `<a href="${esc(e.vicResult)}" rel="noreferrer" aria-label="2026 election result (VEC) for ${esc(e.name)}">2026 election result (VEC)</a>`
        : e.missingResult ? '2026 result unavailable'
        : e.election_count ? `${e.election_count} election${e.election_count === 1 ? '' : 's'} recorded`
        : e.status === 'historical' ? 'No election results on record' : 'No election results yet';
      return `<li class="el-directory-row">${face}<div class="el-seat"><a class="el-name" href="${esc(e.url)}">${esc(e.name)}</a><span class="el-meta">${esc(JURISDICTIONS[e.jurisdiction])} · ${esc(CHAMBERS[e.chamber] || e.chamber)}${e.jurisdiction === 'federal' ? ` · ${esc(e.state_code.toUpperCase())}` : ''}${e.status === 'historical' ? ' · Historical' : ''}</span></div><div class="el-holders">${coverage ? `<small>${esc(coverage)}</small>` : ''}${e.elected ? e.elected.map(m => `${esc(m.name)} · ${esc(m.party)}`).join('<br>') + '<small>Elected 28 November 2026</small>' : holders.length ? holders.map((m) => `<a href="${esc(personURL(m.person))}">${esc(m.person.name)}</a>${m.party ? ` · <a class="el-party" href="${partyUrl(m.party)}">${partyChipHTML(m.party)}</a>` : ''}`).join('<br>') : e.status === 'historical' ? 'See representation history' : e.representation_status === 'verified' ? 'Vacant' : 'Representation not yet verified'}${!coverage && !e.elected && e.representation_as_of && !(e.representation_status === 'verified' && !holders.length) ? `<small>Verified ${esc(date(e.representation_as_of))}</small>` : ''}</div><span class="el-meta">${resultLabel}</span></li>`;
    },
    fineprint: `Coverage varies by parliament. A missing representative or result means the records do not confirm one yet. ABS state outlines use 2025 statistical geography. <a href="/electorates/manifest.json">Sources and reference downloads</a>.`,
  };
}

export function outlineHTML(boundary, name) {
  if (!boundary?.geometry) return '';
  const geometry = boundary.geometry;
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : [];
  const coords = polygons.flat(2);
  if (!coords.length || coords.some((p) => !p.every(Number.isFinite))) return '';
  const latitude = coords.reduce((sum, p) => sum + p[1], 0) / coords.length;
  const cos = Math.cos(latitude * Math.PI / 180);
  const points = coords.map(([x, y]) => [x * cos, -y]);
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), width = Math.max(...xs) - x0 || 1, height = Math.max(...ys) - y0 || 1;
  const scale = Math.min(280 / width, 180 / height);
  const path = polygons.map((rings) => rings.map((ring) => ring.map(([x, y], i) => `${i ? 'L' : 'M'}${(10 + (280 - width * scale) / 2 + (x * cos - x0) * scale).toFixed(2)},${(10 + (180 - height * scale) / 2 + (-y - y0) * scale).toFixed(2)}`).join(' ') + ' Z').join(' ')).join(' ');
  return `<figure class="el-outline"><svg viewBox="0 0 300 200" role="img" aria-label="${esc(name)} boundary outline"><path d="${path}" fill-rule="evenodd"/></svg></figure>`;
}
/** A 44 portrait for a byline: the photo when the map has one, else a blank circle (never initials). */
const portraitHTML = (name, photoUrlFor) => {
  const src = name ? photoUrlFor(name) : null;
  return src ? `<img class="ui-byline-portrait" src="${esc(src)}" alt="" width="44" height="44" loading="lazy">` : '<span class="ui-byline-portrait" aria-hidden="true"></span>';
};
/** A person as a byline row: portrait, name, party label(s), one meta line. */
function bylineHTML(p, parties, meta, photoUrlFor) {
  const name = p ? displayName(p.name) : '';
  const url = p && personURL(p);
  const who = url && url !== '/subject/person' ? `<a class="ui-byline-name" href="${esc(url)}">${esc(name)}</a>` : `<span class="ui-byline-name">${esc(name || 'Unresolved person')}</span>`;
  return `<li class="ui-byline">${portraitHTML(p?.name, photoUrlFor)}<div><div class="ui-byline-who">${who}${parties ? ` ${parties}` : ''}</div>${meta ? `<span class="ui-byline-meta">${meta}</span>` : ''}</div></li>`;
}
function memberHTML(m, people, photoUrlFor) {
  return bylineHTML(people[m.person_id] || m.person, m.party ? partyLabelHTML(m.party) : '', '', photoUrlFor);
}
/** A relation's vintage in words: the year it was recorded for, never the
 *  pipeline's own label ("2026 source configuration"). */
/** A block's own sources, by the record keys it is drawn from: each opens in its source sheet. */
function sourcesOf(detail, keys) {
  const ids = new Set();
  const walk = (v) => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (k === 'sources' && Array.isArray(x)) x.forEach((id) => ids.add(id)); else if (k !== 'sources') walk(x); } };
  for (const k of keys) walk(detail[k]);
  return [...ids].map((id) => detail.sources[id]).filter(Boolean);
}
const originalsOf = (list) => list.map((s) => ({ label: s.label, href: sourceURL(s.url) }));
/** The newest retrieval among a block's sources: the date its line carries. */
const retrieved = (list) => list.map((s) => String(s.fetched_at || '').slice(0, 10)).filter(Boolean).sort().pop() || '';
const licences = (list) => [...new Set(list.map((s) => s.licence).filter(Boolean))].map(esc).join('; ');
const countRows = (c, kind) => c.candidates.flatMap(p => p.votes.filter(v => v.kind === kind).map(v => ({ ...v, p })));
const validVotes = v => Number.isSafeInteger(v.votes) && v.votes >= 0;
// A two-party count can have different finalists. Only use the actual
// two-candidate count, with matching totals and a recorded winner.
function electionOutcome(c) {
  if (c.status !== 'final' || c.vacancies !== 1 || c.candidates.filter(p => p.elected).length !== 1) return null;
  const final = countRows(c, 'tcp');
  if (final.length !== 2 || !final.every(validVotes)) return null;
  const [winner, other] = final.sort((a, b) => b.votes - a.votes);
  const lead = winner.votes - other.votes;
  if (!winner.p.elected || other.p.elected || lead <= 0 || winner.denominator !== other.denominator ||
      winner.denominator !== winner.votes + other.votes) return null;
  const result = `${winner.p.name} won by ${number(lead)} ${lead === 1 ? 'vote' : 'votes'} after preferences.`;
  const first = countRows(c, 'primary').sort((a, b) => b.votes - a.votes);
  if (first.length === c.candidates.length && new Set(first.map(v => v.p)).size === first.length &&
      first.every(validVotes) && !first[0].p.elected && first[0].votes > first[1].votes) {
    return `${result} ${first[0].p.name} led on first preferences.`;
  }
  return result;
}
const candidateParty = p => !p.party || p.party === 'Unknown' ? 'No party listed' : p.party;
// Only describe a shared base when every count is complete and reconciles.
function commonVoteTotal(c, kinds) {
  if (c.status !== 'final' || !kinds.includes('primary')) return null;
  const total = c.candidates[0]?.votes.find(v => v.kind === 'primary')?.denominator;
  if (!Number.isSafeInteger(total) || total <= 0) return null;
  for (const kind of kinds) {
    const rows = countRows(c, kind);
    if (rows.length !== (kind === 'primary' ? c.candidates.length : 2) || new Set(rows.map(r => r.p)).size !== rows.length ||
        rows.some(r => r.denominator !== total || !validVotes(r)) ||
        rows.reduce((sum, r) => sum + r.votes, 0) !== total) return null;
  }
  return total;
}
// Many by-elections have one division page for both stages. Use the actual
// vote citations, without constructing an address from the seat or date.
function countLinks(c, sources) {
  const stages = new Map();
  for (const p of c.candidates) for (const v of p.votes) for (const id of v.sources || []) {
    const url = sources?.[id]?.url;
    if (!/^https:\/\/results\.aec\.gov\.au\//.test(url || '')) continue;
    if (!stages.has(url)) stages.set(url, new Set());
    stages.get(url).add(v.kind);
  }
  const labels = { primary: 'first preferences', tcp: 'two-candidate count', tpp: 'two-party count' };
  return [...stages].map(([url, kinds]) => {
    const [kind] = kinds;
    const label = kinds.size === 1 && Object.hasOwn(labels, kind) ? labels[kind] : 'division results';
    return `<a href="${esc(url)}" rel="noreferrer">AEC ${label}${/\.csv$/i.test(url) ? ' (CSV)' : ''}</a>`;
  }).join(' · ');
}
function electionHTML(c, people, sources) {
  const outcome = electionOutcome(c);
  const winner = c.candidates.filter((p) => p.elected).map((p) => `${p.name} (${candidateParty(p)})`).join(', ');
  const kinds = ['primary', 'tcp', 'tpp'].filter((kind) => c.candidates.some((p) => p.votes.some((v) => v.kind === kind)));
  const total = commonVoteTotal(c, kinds);
  const links = countLinks(c, sources);
  const label = { primary: 'First preferences', tcp: 'Two-candidate preferred', tpp: 'Two-party preferred' };
  const value = (p, kind) => {
    const v = p.votes.find((v) => v.kind === kind);
    return v ? `${number(v.votes)}${v.denominator ? `<small>${(100 * v.votes / v.denominator).toFixed(2)}%</small>` : ''}` : '—';
  };
  return `<li><details class="ui-disclosure el-election"><summary><span class="el-election-head"><span class="ui-row-name">${c.election.kind === 'by_election' ? 'By-election' : 'General election'}</span><span class="ui-row-meta"><span><time datetime="${esc(c.election.poll_date)}">${esc(date(c.election.poll_date))}</time> · ${esc(winner || 'No elected candidate recorded')}</span></span></span></summary><div class="ui-disclosure-body el-election-body">${outcome ? `<p><strong>${esc(outcome)}</strong></p>` : ''}<p class="el-election-meta">${esc(c.status)} result · ${esc(c.voting_system)} · ${c.vacancies} ${c.vacancies === 1 ? 'seat' : 'seats'} contested${c.boundary_version_id ? '' : ' · Boundary not recorded'}</p>
    ${total ? `<p>Percentages use ${number(total)} formal votes${kinds.length > 1 ? ' in each count' : ''}.</p>` : ''}
    ${links ? `<p class="el-election-meta">${links}</p>` : ''}
    <div class="el-table-scroll" tabindex="0" role="region" aria-label="Candidate results for ${esc(date(c.election.poll_date))}"><table><caption>${esc(c.election.name)}: ${c.candidates.length} candidates</caption><thead><tr><th scope="col">Candidate and party</th>${kinds.map((k) => `<th scope="col">${label[k]}</th>`).join('')}</tr></thead><tbody>${c.candidates.map((p) => `<tr><th scope="row">${p.person_id && people[p.person_id] ? `<a href="${esc(personURL(people[p.person_id]))}">${esc(p.name)}</a>` : esc(p.name)}${p.elected ? ` ${statusLabelHTML('Elected', 'done')}` : ''}<small>${esc(candidateParty(p))}</small></th>${kinds.map((k) => `<td>${value(p, k)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div></details></li>`;
}
const INDICATORS = {
  population: ['Population', 'people'],
  median_age: ['Median age', 'years'],
  median_income: ['Median personal income', '$/week'],
  median_household_income_weekly: ['Median household income', '$/week'],
  median_rent_weekly: ['Median rent', '$/week'],
  median_mortgage_monthly: ['Median mortgage', '$/month'],
  homeownership_pct: ['Home ownership', '%'],
  rental_pct: ['Renting', '%'],
  unemployment_rate: ['Unemployment', '%'],
  labour_force_participation: ['Labour force participation', '%'],
  university_pct: ['University qualification', '%'],
  born_overseas_pct: ['Born overseas', '%'],
  indigenous_pct: ['Aboriginal and Torres Strait Islander', '%'],
  average_household_size: ['Average household size', 'people'],
};
const unitOf = (value, unit) => unit === '%' ? `${number(value)}%` : unit.startsWith('$') ? `$${number(value)}${unit.slice(1)}` : `${number(value)} ${unit}`;
// Bases used by the 2021 G01, G37 and G43 calculations in parli/ingest/abs_profiles.py.
function censusNotes(d) {
  if (d.year !== 2021) return [esc(d.note)];
  const i = d.indicators;
  return [esc(d.note),
    (i.homeownership_pct != null || i.rental_pct != null) && 'Home ownership and renting are shares of occupied private dwellings.',
    i.born_overseas_pct != null && 'The share born overseas counts people who stated a birthplace.',
    i.university_pct != null && 'The university figure is the share of people aged 15 and over with a bachelor’s degree, postgraduate degree, graduate diploma or graduate certificate.'];
}
/** Who lives here (the Census): population is the block's one figure; the rest is a key/value list. */
function censusHTML(d) {
  const rows = Object.entries(INDICATORS).filter(([key]) => key !== 'population' && d.indicators[key] != null);
  return `${d.indicators.population != null ? `<div class="ui-stats"><p class="ui-stat"><b class="ui-stat-value">${number(d.indicators.population)}</b><span class="ui-stat-label">people, ${esc(d.vintage)}</span></p></div>` : ''}
    <dl class="ui-kv el-demographics" data-variant="ledger">${rows.map(([key, [label, unit]]) => `<div><dt>${esc(label)}</dt><dd>${esc(unitOf(d.indicators[key], unit))}</dd></div>`).join('')}</dl>`;
}
/**
 * "Held by Labor since 1996": the run of one party back from the seat's open service record, read from
 * the dated service records only. The run stops at a different party ("since 1996") or where the
 * records stop or name no party ("since at least 1993": they cover no further). Null for a
 * multi-member electorate, a historical seat, an as-at view, or a current record without a party.
 */
export function heldSinceLine(detail) {
  if (!detail || detail.status === 'historical' || Number(detail.capacity || 1) > 1) return null;
  const periods = [...(detail.terms || [])].sort((a, b) => String(b.start || '').localeCompare(String(a.start || '')))
    .map((t) => ({ term: t, list: [...(t.party_periods || [])].sort((a, b) => String(b.start || '').localeCompare(String(a.start || ''))) }));
  const open = periods[0];
  if (!open || open.term.end || !validDate(open.term.start || '')) return null;
  const party = open.list[0]?.party;
  if (!party || open.list[0].end) return null;
  // The dated roster and the service history are reviewed separately. Only
  // claim continuity when the current holder and party agree, including codes such as CA.
  if (detail.representation_status === 'verified') {
    const [member] = detail.representatives || [];
    const partyCode = label => PARTY_MAP[label.toLowerCase()]?.[1] || label;
    if (detail.representatives?.length !== 1 || !member?.person_id || member.person_id !== open.term.person_id ||
        !member.party || partyCode(member.party) !== partyCode(party)) return null;
  }
  let since = open.list[0].start || open.term.start, definite = false;
  outer: for (const { term, list } of periods) {
    if (!list.length) break;
    for (const p of list) {
      if (p.party !== party) { definite = true; break outer; }
      since = p.start || term.start || since;
    }
  }
  const year = String(since || '').slice(0, 4);
  if (!/^\d{4}$/.test(year)) return null;
  return { party, year, text: `Held by ${party} since ${definite ? '' : 'at least '}${year}` };
}
/**
 * The members the next-steps block may name as this seat's own, of today (see profileHTML).
 * None at a past date or for a dissolved house. A Victorian seat, in either house, needs evidence that only
 * the parliament elected on 28 November 2026 can give, member by member: a reviewed `seated_on`, or an open
 * day-dated service term, after polling day. The roster's `as_of` is the day the parliament's member list was
 * fetched, not a term date: a list refetched in December can still return the outgoing members, so it proves
 * nothing. A member whose recorded service began on or before polling day is never named, whatever the fetch date.
 */
export function nextStepsMembers(detail, on = '', members = []) {
  if (on || detail.dissolved_for) return [];
  if (detail.jurisdiction !== 'vic') return members;
  if (detail.status !== 'current' || detail.representation_status !== 'verified') return [];
  const pollDay = VIC_ELECTION_POLLS_CLOSE.slice(0, 10);
  return members.filter((m) => {
    const began = [m.seated_on, ...(detail.terms || []).filter((t) => t.person_id === m.person_id && !t.end && t.start_precision === 'day').map((t) => t.start)]
      .filter((value) => value != null && value !== '');
    return began.length > 0 && began.every((day) => validDate(day) && day > pollDay);
  });
}
// The latest service recorded for a former seat is independent of the
// current roster. Never substitute it for an as-of or vacancy observation.
function lastHistoricalService(detail, terms) {
  if (detail.status !== 'historical' || detail.capacity !== 1 || detail.representation_status !== 'unknown' ||
      detail.representatives.length || detail.rosters?.length || !terms.length) return null;
  const [last, ...earlier] = terms; // newest start first
  if (!detail.people[last.person_id]?.name || !last.sources?.some(id => sourceURL(detail.sources[id]?.url)) ||
      !terms.every(t => t.start_precision === 'day' && t.end_precision === 'day' && validDate(t.start) && validDate(t.end) && t.start < t.end) ||
      earlier.some(t => t.end > last.start)) return null;
  return last;
}
/* One title and one meta line (no kicker), ⋯ on the title's row; then
   sections (ui-section), each ending in one source line that opens its
   originals, dates, notes and licences. Who holds the seat and its boundary sit
   side by side; the date control lives in Representation history, a list of
   bylines; the census is one figure and a key/value list; the downloads and
   reference ID sit under ⋯ and in the representation sheet. */
export function profileHTML(detail, on = '', { photoUrlFor = () => null, councilEnded = false, declaration = null } = {}) {
  const selected = on ? representationAt(detail, on) : { status: detail.representation_status, members: detail.representatives, as_of: detail.representation_as_of };
  const plural = Math.max(detail.capacity || 1, selected.members.length) > 1;
  // A Victorian Assembly seat whose house has expired has no current member: the roster names who was
  // the member until then. dissolved_for clears when the new parliament's roster is exported.
  // A Council region has no record of its own: its caller says whether the index still holds the Assembly ended.
  const ended = !on && vicAssemblyEnded(detail), regionEnded = !on && detail.chamber === 'vic_lc' && councilEnded;
  const coverage = ended || regionEnded ? '' : rosterCountNote(selected.status, selected.as_of, selected.members.length, detail.capacity);
  const title = on ? `Representation on ${date(on)}` : coverage ? 'Members on record' : ended && vicSeatVacantAtExpiry(detail) ? 'Member' : ended || regionEnded ? `${regionEnded ? 'Members' : 'Member'} ${vicExpiredPhrase(detail, !!declaration)}` : `${detail.status === 'historical' ? 'Last recorded member' : 'Current member'}${plural ? 's' : ''}`;
  // The upper house a seat sits within represents its people too; any other relation is named as such.
  const upperOnly = detail.relations.every((r) => r.kind === 'within_upper_house');
  const boundary = [...detail.boundaries].filter((b) => b.geometry).sort((a, b) => Number(b.geometry_kind === 'official') - Number(a.geometry_kind === 'official') || String(b.applicable_election_date || b.effective_from || b.vintage || '').localeCompare(String(a.applicable_election_date || a.effective_from || a.vintage || '')))[0];
  const terms = [...detail.terms].sort((a, b) => (b.start || '').localeCompare(a.start || ''));
  const people = detail.people;
  const nswGuide = !on && nswDistrictGuide(detail);
  const former = !on && lastHistoricalService(detail, terms);
  const serviceRow = t => bylineHTML(people[t.person_id], (t.party_periods || []).map((p) => partyLabelHTML(p.party) || esc(p.party || '')).filter(Boolean).join(' → '),
    t.end ? `<time>${esc(date(t.start))}</time> to <time>${esc(date(t.end))}</time>` : `Since <time>${esc(date(t.start))}</time>`, photoUrlFor);
  const held = former ? sourcesOf({ terms: [former], sources: detail.sources }, ['terms']) : sourcesOf(detail, ['rosters', 'terms', 'keys']);
  // On a long list, keep the source within reach of the count it supports.
  const memberSource = sourceLineHTML({ updated: selected.as_of || '', dateLabel: 'As at', source: former ? 'Parliamentary service record' : 'Electoral and parliamentary records',
    state: selected.status === 'partial' ? 'partial' : '',
    originals: originalsOf(held), licence: licences(held),
    facts: [['Reference ID', `<code class="el-id">${esc(detail.electorate_id)}</code>`]],
    notes: [former || selected.status === 'historical' ? 'Dated service records may be incomplete.' : selected.status === 'partial' ? 'Partial roster; other members may be missing.' : 'Election winners and present-day representation can differ.',
      'Representation is shown only as the dated records give it.'] });
  const outline = boundary ? sourcesOf({ boundaries: [boundary], sources: detail.sources }, ['boundaries']) : [];
  const contests = sourcesOf(detail, ['elections']);
  const service = sourcesOf(detail, ['terms']);
  const census = sourcesOf(detail, ['demographics']);
  const line = (list, opts) => sourceLineHTML({ updated: retrieved(list), dateLabel: 'As at', originals: originalsOf(list), licence: licences(list), ...opts });
  const heldSince = on || ended || regionEnded ? null : heldSinceLine(detail);
  // The release's own vacancy record gives the last member and the day their service ended (seat-vacancy.js).
  const lastMember = on ? null : seatVacancy(detail)?.last || null;
  // The next-steps block names a member, or says a seat "represents you", only where the page can say so of today:
  // not at a past date and not for a dissolved house, and on a Victorian page only members whose own service is
  // recorded as beginning after the 2026 poll (nextStepsMembers). With nobody to name, no seat "represents you" either.
  const named = nextStepsMembers(detail, on, selected.status === 'conflicting' ? [] : selected.members);
  const sitting = detail.status !== 'historical' && (named.length > 0 || (!on && !detail.dissolved_for && detail.jurisdiction !== 'vic'));
  return `<div class="ui-page-head el-head"><h1 id="subject-title" tabindex="-1">${esc(detail.name)}</h1>${heldSince ? `<p class="ui-page-meta el-held-since">${esc(heldSince.text)}</p>` : ''}<p class="ui-page-meta">${esc(CHAMBERS[detail.chamber] || detail.chamber)} · ${esc(detail.state_code.toUpperCase())}${detail.capacity > 1 ? ` · ${detail.capacity} seats` : ''}${detail.status === 'historical' ? ' · Historical electorate' : ''}</p>
    <div class="page-actions">${moreMenuHTML([
      { href: detail.detail_url, label: 'Download this electorate', detail: 'JSON, electorate records with their sources' },
      ...(!on && declaration ? [{ href: VIC_DECLARATIONS, label: 'Download Victorian election results', detail: 'JSON, all 2026 districts and regions' }] : []),
      { href: '/subject/electorate', label: 'All electorates' },
    ], 'More about this electorate')}</div></div>
    ${nswGuide ? `<p><a href="${esc(nswGuide)}">NSW election 2027 · Voting dates and 2023 results for ${esc(detail.name)}</a></p>` : ''}
    ${!on && missingVicResult(detail, declaration) ? `<p>The 2026 election result is unavailable here. ${retryVicResults} · ${vicResultsLink}</p>` : ''}
    ${!on && declaration ? `<section id="el-declaration" class="ui-section el-section">${declarationBody(declaration, esc)}</section>` : ''}
    <div class="el-intro"><section id="el-held" class="ui-section"><h2 class="ui-section-title">${esc(title)}</h2>
      ${coverage ? `<p class="ui-section-note">${esc(coverage)}</p>${memberSource}` : ''}
      ${former ? `<ul class="ui-list el-members" data-rule="none">${serviceRow(former)}</ul>` : ended && vicSeatVacantAtExpiry(detail) ? `<p class="ui-empty">${esc(vicVacantSentence(detail, !!declaration))}${lastMember ? ` ${lastMemberText(`<a href="${esc(personURL(lastMember))}">${esc(displayName(lastMember.name))}</a>`, lastMember.end)}` : ''}</p>` : selected.status === 'conflicting' ? '<p class="ui-empty">The service records for this date conflict.</p>' : selected.members.length ? `<ul class="ui-list el-members" data-rule="none">${selected.members.map((m) => memberHTML(m, people, photoUrlFor)).join('')}</ul>` : `<p class="ui-empty">${selected.status === 'verified' ? 'Vacant at this observation.' : 'No confirmed representative for this date.'}</p>`}${on ? `<p class="el-latest"><a href="${esc(detail.url)}">Latest check</a></p>` : ''}
      ${coverage ? '' : memberSource}</section>
    ${boundary ? `<section class="ui-section el-outline-block"><h2 class="ui-section-title">Boundary</h2>${outlineHTML(boundary, detail.name)}${line(outline, { source: `${boundary.geometry_kind === 'official' ? 'AEC election boundary' : 'ABS statistical outline'}, ${boundary.vintage}`, notes: [esc(boundary.note), 'Simplified for display.', on ? 'This outline is not a reconstruction of the selected date.' : ''] })}</section>` : ''}</div>
    ${nextSteps ? nextSteps.nextStepsHTML(nextSteps.electorateNextSteps(detail, { members: named, personHref: personURL, displayName, sitting }), { pageType: 'electorate', id: 'el-next' }) : ''}
    ${detail.elections.length ? `<section id="el-elections" class="ui-section el-section"><h2 class="ui-section-title">Election timeline</h2><ol class="ui-list el-timeline">${detail.elections.map((c) => electionHTML(c, people, detail.sources)).join('')}</ol>
      ${line(contests, { source: 'AEC results', notes: [`${detail.elections.length} ${detail.elections.length === 1 ? 'contest' : 'contests'} recorded; any gaps are missing records.`, 'Percentages use each count’s recorded denominator. “—” means no result for that candidate in that count. TCP and TPP are distinct counts.'] })}</section>` : ''}
    <section id="el-history" class="ui-section el-section"><div class="ui-section-head"><h2>Representation history</h2>
      <form id="el-asof-form" class="el-asof"><label for="el-asof">On a date</label><input id="el-asof" class="ui-input" name="asof" type="date" value="${esc(on)}" required><button type="submit" class="ui-button">Show</button></form></div>
      ${terms.length ? `<ol class="ui-list el-service">${terms.map(serviceRow).join('')}</ol>
      ${line(service, { source: 'Service records', notes: ['Dated service records, newest first. Party changes may create a new period. A period’s end date is the day its service ended. Open-ended records are not proof of current membership.'] })}` : '<p class="ui-empty">No earlier service records for this electorate yet.</p>'}</section>
    ${detail.demographics.length ? `<section id="el-context" class="ui-section el-section"><h2 class="ui-section-title">Who lives here</h2>${detail.demographics.map(censusHTML).join('')}
      ${line(census, { source: detail.demographics.map((d) => d.vintage).join('; '), notes: detail.demographics.flatMap(censusNotes) })}</section>` : ''}
    ${detail.relations.length ? `<section class="ui-section el-section"><h2 class="ui-section-title">${upperOnly && sitting ? 'Also represents you' : 'Related electorates'}</h2><ul class="ui-list el-related" data-rule="none">${detail.relations.map((r) => `<li><a href="/subject/electorate/${esc(r.related.slug)}">${esc(r.related.name)}</a> · ${esc(CHAMBERS[r.related.chamber] || r.related.chamber)}</li>`).join('')}</ul></section>` : ''}`;
}
export async function renderProfile({ body, slug, on, isActive, setCrumbs, goRoute, manageFocus, loadPhotos = null }) {
  try {
    const data = await loadIndex();
    if (!isActive()) return;
    const entry = data.electorates.find((e) => e.slug === slug || e.electorate_id === slug);
    if (!entry) {
      // No electorate at this address: the one not-found block (not-found.js).
      const heading = renderNotFound(body, { kind: 'electorate', slug, headingId: 'subject-title' });
      document.title = 'No electorate at this address · OPAX';
      setCrumbs([{ label: 'Electorates', href: '/subject/electorate' }, { label: 'Not found' }]);
      if (manageFocus) heading?.focus();
      return;
    }
    // Portraits for the bylines: the photo map in parallel, never blocking the page on it.
    const [detail, photoUrlFor, results] = await Promise.all([json(entry.detail_url), loadPhotos ? loadPhotos().catch(() => null) : null,
      !on && entry.jurisdiction === 'vic' ? json(VIC_DECLARATIONS).catch(() => null) : null, nextStepsReady]);
    if (!isActive()) return;
    if (on && !validDate(on)) { body.innerHTML = `<h1 id="subject-title" tabindex="-1">Invalid date</h1><p><a href="${esc(entry.url)}">Return to ${esc(entry.name)}</a></p>`; return; }
    const declaration = declarationFor(entry, results);
    document.title = electorateTitle(entry.name, declaration);
    setCrumbs([{ label: 'Electorates', href: '/subject/electorate' }, { label: entry.name }]);
    body.innerHTML = profileHTML(detail, on, { ...(photoUrlFor ? { photoUrlFor } : {}), councilEnded: vicCouncilEnded(data.electorates), declaration });
    body.querySelector('#el-asof-form').addEventListener('submit', (event) => { event.preventDefault(); const value = body.querySelector('#el-asof').value; if (validDate(value)) goRoute(`${entry.url}?asof=${value}`); });
    if (manageFocus) body.querySelector('#subject-title')?.focus();
  } catch {
    if (isActive()) body.innerHTML = `<h1 id="subject-title" tabindex="-1">Electorate</h1><p>The electorate's record could not load just now. <a href="${esc(location.pathname + location.search)}">Try again</a></p>`;
  }
}
