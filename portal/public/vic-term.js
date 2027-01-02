/* Who a Victorian seat's member was when its house's term ended, and how a person stands to that.
 *
 * One rule for every reader (the election pages, electorate profiles, person titles and Ask): while
 * the electorates index still holds the Assembly ended (dissolved_for), the member of a seat is whoever
 * that seat's own index row names, the roster the parliament published, which carries each by-election
 * winner of the term. A person is "Member for X until the Assembly expired on 3 November" only when a
 * row names them. A recorded representation in the speech roster does not: it keeps earlier members of
 * the seat (a member who resigned before a by-election) and surname prints that hold several people.
 *
 * test/vic-term.test.mjs checks the rule over every Victorian seat in the published roster and index.
 */
import { VIC_ASSEMBLY_EXPIRED_AT, vicAssemblyEnded, vicCouncilEnded, vicAssemblyExpiredPhrase, vicCouncilExpiredPhrase } from './vic-election.js?v=7e7ebc4ef3';
import { shortDate } from './format.js';
import { rosterFold, rosterIsPerson } from './roster-party.js';

/** Whether a seat row's representative is this person. The state roster's own ID decides where the person
 *  carries one; a former federal member's APH number is another parliament's scheme and cannot be compared
 *  with it, so the exact full name decides for them (never a surname print: rosterIsPerson). */
export const vicIsMember = (rep, person) => rosterIsPerson(rep, /^\d+$/.test(String(person?.pid ?? '')) ? { ...person, pid: null } : person);

/* Reviewed exceptions: seats with no member on the day the term ended, where the published roster was
 * fetched before the vacancy and still names someone. The member's service ended with no by-election
 * before the Assembly expired, so the seat reads "Vacant when the Assembly expired on 3 November." and
 * nobody is named its member at expiry. Add a seat only on a reliable dated source.
 *   Brunswick: ABC News, 19 September 2026; the roster in the index was fetched on 9 September 2026. */
export const VIC_VACANT_AT_EXPIRY = [
  { chamber: 'vic_la', electorate: 'Brunswick' },
];

const victorian = (row) => row?.jurisdiction === 'vic' && (row.chamber === 'vic_la' || row.chamber === 'vic_lc');
/** Whether a seat's house has ended and the new parliament's roster has not loaded for it. The Council
 *  has no record of its own: it follows the Assembly's rows (Constitution Act 1975 s 28(2)). */
export const vicSeatEnded = (row, rows) => victorian(row) && (row.chamber === 'vic_la' ? vicAssemblyEnded(row) : vicCouncilEnded(rows));
export const vicSeatVacantAtExpiry = (row) => victorian(row) &&
  VIC_VACANT_AT_EXPIRY.some((v) => v.chamber === row.chamber && rosterFold(v.electorate) === rosterFold(row.name));
/** The members a seat's row names for the day its term ended: none for a seat that was vacant. */
export const vicMembersAtExpiry = (row, rows) => vicSeatEnded(row, rows) && !vicSeatVacantAtExpiry(row) ? row.representatives || [] : [];
/** "until the Assembly expired on 3 November", or the Council's form for a region. */
export const vicExpiredPhrase = (row, withYear = false) => {
  const phrase = row?.chamber === 'vic_lc' ? vicCouncilExpiredPhrase() : vicAssemblyExpiredPhrase();
  return withYear ? `${phrase} ${VIC_ASSEMBLY_EXPIRED_AT.slice(0, 4)}` : phrase;
};
/** "Member for Richmond", "Member for Northern Victoria Region". */
export const vicMemberRole = (row) => `Member for ${row.name}${row.chamber === 'vic_lc' ? ' Region' : ''}`;
/** "Vacant when the Assembly expired on 3 November." */
export const vicVacantSentence = (row, withYear = false) => `Vacant ${vicExpiredPhrase(row, withYear).replace(/^until /, 'when ')}.`;

/**
 * How a person stands to the ended Victorian houses.
 *   { row }       a seat's row names them as its member when the term ended
 *   { row: null } they have a recorded Victorian seat in an ended house and no row names them: a
 *                 former member, or a surname print, never a sitting one
 *   null          no ended Victorian house concerns them: other rules decide
 * @param {{name: string, pid?: string|null, representation?: {electorate: string, jurisdiction: string, chamber: string}[]|null}} person
 * @param {object[]|null|undefined} rows the electorates index
 */
export function vicTermEnd(person, rows) {
  if (!person?.name || !Array.isArray(rows)) return null;
  const seats = (person.representation || []).filter(victorian);
  // A person the speech roster records no Victorian seat for can still be a row's member (a presiding
  // officer Hansard prints only by office): the row decides.
  for (const row of rows) {
    if (vicMembersAtExpiry(row, rows).some((rep) => vicIsMember(rep, person))) return { row };
  }
  const assemblyEnded = rows.some(vicAssemblyEnded);
  const ended = seats.some((seat) => {
    if (seat.chamber === 'vic_lc') return assemblyEnded;
    const own = rows.filter((row) => row.jurisdiction === 'vic' && row.chamber === 'vic_la' && rosterFold(row.name) === rosterFold(seat.electorate));
    // A seat the index no longer has (abolished in 2022) belongs to no sitting house either.
    return own.length ? own.some(vicAssemblyEnded) : assemblyEnded;
  });
  return ended ? { row: null } : null;
}

/** Whether both houses of a new parliament are seated: every Victorian row is verified on a roster dated after the
 *  last term ended, and none is still marked ended. */
export const vicSeated = (rows) => {
  const all = Array.isArray(rows) ? rows.filter((row) => victorian(row) && (row.status ?? 'current') === 'current') : [];
  return ['vic_la', 'vic_lc'].every((chamber) => all.some((row) => row.chamber === chamber)) && !all.some(vicAssemblyEnded) &&
    all.every((row) => row.representation_status === 'verified' && String(row.representation_as_of || '') > VIC_ASSEMBLY_EXPIRED_AT.slice(0, 10));
};
/**
 * Whether a person with a recorded Victorian seat is out of the new parliament: both houses are seated and no
 * seat's row names them. A recent speech does not make them a sitting member. A surname print ("McLeish") cannot be
 * matched to a row, so it is out only when nobody of that surname holds the seat recorded for it.
 */
export function vicLeft(person, rows) {
  const seats = (person?.representation || []).filter(victorian);
  if (!person?.name || !seats.length || !vicSeated(rows)) return false;
  const seated = rows.filter(victorian);
  if (seated.some((row) => (row.representatives || []).some((rep) => vicIsMember(rep, person)))) return false;
  if (/\s/.test(person.name.trim())) return true;
  const surname = rosterFold(person.name);
  return !seats.some((seat) => seated.some((row) => row.chamber === seat.chamber && rosterFold(row.name) === rosterFold(seat.electorate) &&
    (row.representatives || []).some((rep) => rosterFold(rep.person?.name).endsWith(' ' + surname))));
}
/**
 * "former Member for Bendigo East" for someone out of the new parliament, with the seat's row where the index has one;
 * null for anyone else, and for a person who sits in another parliament or whose record names another state's.
 */
export function vicFormerRole(person, rows) {
  const recorded = person?.representation || [], seats = recorded.filter(victorian);
  if (person?.current === true || person?.speech_scope || !seats.length || !recorded.every((r) => victorian(r) || r.jurisdiction === 'federal') || !vicLeft(person, rows)) return null;
  // Some rosters append portfolios ("Williamstown – Minister for Ports").
  const { chamber, electorate } = seats.find((r) => !r.end) || seats[0], seat = electorate.split(/\s+[–—-]\s+/)[0].trim();
  return { word: chamber === 'vic_lc' ? 'former MLC for ' : 'former Member for ', seat,
    row: rows.find((row) => victorian(row) && row.chamber === chamber && rosterFold(row.name) === rosterFold(seat)) || null };
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** The day the term ended, as a title dates it: "3 November 2026", or "3 Nov 2026" where room is short. */
export function vicTermEndDay() {
  const [year, month, day] = VIC_ASSEMBLY_EXPIRED_AT.slice(0, 10).split('-').map(Number);
  return { long: `${day} ${MONTHS[month - 1]} ${year}`, short: `${day} ${MONTHS[month - 1].slice(0, 3)} ${year}` };
}

// A declaration is evidence of election. It supplies no service dates, party
// membership changes, person links or replacements for the outgoing roster.
export const VIC_RESULTS = 'https://www.vec.vic.gov.au/results/2026-results';
export const VIC_DECLARATIONS = '/vic-declarations-2026.json';
export function declarationFor(seat, data, now = Date.now()) {
  if (seat?.jurisdiction !== 'vic' || seat.status !== 'current' || data?.election_day !== '2026-11-28') return null;
  // Do not show an election result in a replay from before its snapshot.
  if (typeof data.fetched !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.fetched)) return null;
  const available = Date.parse(data.fetched + 'T00:00:00+11:00');
  if (!Number.isFinite(available) || data.fetched < data.election_day || now < available ||
      new Date(data.fetched + 'T00:00:00Z').toISOString().slice(0, 10) !== data.fetched) return null;
  const row = data.seats?.[seat.name];
  const district = seat.chamber === 'vic_la';
  if (!row || (!district && seat.chamber !== 'vic_lc') || row.chamber !== seat.chamber ||
      !Array.isArray(row.members) || row.members.length !== (district ? 1 : 5) ||
      !row.members.every(m => typeof m?.name === 'string' && m.name.trim() && typeof m.party === 'string' && m.party.trim()) ||
      new Set(row.members.map(m => m.name.trim())).size !== row.members.length) return null;
  const area = seat.name.replaceAll(' ', '-');
  const path = district ? `district-election-page/results-by-district/${area}-District-results`
    : `region-election-page/region-summary-page/${area}-Region-results`;
  if (district && (!Number.isSafeInteger(row.votes) || !Number.isSafeInteger(row.against_votes) ||
      row.votes <= row.against_votes || row.against_votes < 0 || !row.against ||
      !Number.isFinite(row.share) || !Number.isFinite(row.against_share) ||
      Math.abs(row.share - 100 * row.votes / (row.votes + row.against_votes)) > 0.00501 ||
      Math.abs(row.against_share + row.share - 100) > 0.01)) return null;
  if (row.url !== VIC_RESULTS + '/' + path) return null;
  return { ...row, fetched: data.fetched };
}

// The permanent seat is still the address. Keep election day separate from
// both the date the count was declared and the dates of parliamentary service.
export function electorateTitle(name, row) {
  if (!row) return `${name} · Electorate · OPAX`;
  return row.chamber === 'vic_la'
    ? `Who won ${name} in the 2026 Victorian election? · OPAX`
    : `${name} · 2026 Victorian election · OPAX`;
}

export function declarationText(row) {
  const names = row.members.map(m => `${m.name} (${m.party})`).join(', ');
  return row.chamber === 'vic_la'
    ? `${names} won with ${row.share.toFixed(2)}% after preferences at the 28 November 2026 election.`
    : `${names} were elected on 28 November 2026.`;
}

// Both the Worker and the hydrated page use the final distribution. The
// elected name links to the VEC record, never to a guessed person by name.
export function declarationBody(row, esc) {
  const district = row.chamber === 'vic_la';
  const url = esc(row.url);
  const elected = row.members.map(m => {
    const name = esc(m.name);
    const member = district ? `<a href="${url}" aria-label="${name}, Victorian Electoral Commission result">${name}</a>` : name;
    return `<li><strong>${member}</strong> · ${esc(m.party)}</li>`;
  }).join('');
  const count = district
    ? `<p>After preferences, ${esc(row.members[0].name)} won ${row.votes.toLocaleString('en-AU')} votes (${row.share.toFixed(2)}%) to ${row.against_votes.toLocaleString('en-AU')} (${row.against_share.toFixed(2)}%) for ${esc(row.against)}.</p>`
    : '<p>All five members are listed in the order they were elected.</p>';
  return `<h2 class="ui-section-title">Elected on 28 November 2026</h2>
    <ul class="ui-list" data-rule="none">${elected}</ul>${count}
    <p class="ui-page-meta">Results checked <time datetime="${esc(row.fetched)}">${esc(shortDate(row.fetched))}</time> · <a href="${url}">Final results</a> · © Victorian Electoral Commission · CC BY 4.0</p>
    <p><a href="https://www.parliament.vic.gov.au/members/member-search/">Find your current representatives in the Victorian Parliament</a></p>`;
}
