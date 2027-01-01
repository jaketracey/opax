/* A member's seats as "Next in the record" rows (next-steps.js memberNextSteps), from the
   electorate people file. The person page (app.js, through electorates.js) and the Worker's
   first paint of that page (src/seo-content.ts memberNextStepsHTML) both read them here, so
   the rows the Worker draws are the rows the page keeps. */

import { shortDate } from './format.js';

export const CHAMBERS = { representatives: 'House of Representatives', senate: 'Senate', nsw_la: 'NSW Legislative Assembly', nsw_lc: 'NSW Legislative Council', vic_la: 'Victorian Legislative Assembly', vic_lc: 'Victorian Legislative Council', qld_la: 'Queensland Legislative Assembly', sa_ha: 'SA House of Assembly', sa_lc: 'SA Legislative Council', wa_la: 'WA Legislative Assembly', wa_lc: 'WA Legislative Council', tas_ha: 'Tasmanian House of Assembly', tas_lc: 'Tasmanian Legislative Council', nt_la: 'NT Legislative Assembly', act_la: 'ACT Legislative Assembly' };

const rosterDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

// A verified list can contain fewer names than the chamber has seats. Only compare
// a dated observation with capacity, never service intervals or an unknown roster.
export function rosterCountNote(status, asOf, count, capacity) {
  if (status !== 'verified' || !Number.isSafeInteger(capacity) || !Number.isSafeInteger(count) || count < 1 || count >= capacity) return '';
  if (!rosterDate(asOf)) return '';
  return `The ${shortDate(asOf)} roster lists ${count} ${count === 1 ? 'member' : 'members'} for ${capacity} seats. It does not confirm a current vacancy.`;
}

const nameKey = (name) => String(name).replace(/[‘’ʼ`]/g, "'").toLocaleLowerCase();
/** The one electorate-file person with this name or alias, however its apostrophe is typed; none when two share it. */
export function findPerson(people, name) {
  const key = nameKey(name);
  const matches = people.filter((p) => [p.name, ...(p.aliases || [])].some((n) => nameKey(n) === key));
  return matches.length === 1 ? matches[0] : null;
}

/** Originals for a state profile's dated roster line. The release can cite
 * several lists for one person, including older terms and directory feeds.
 * Keep only their own chamber's list on the date shown beside the link. */
export function memberRosterSources(profile, member, sources) {
  if (!profile || !member || !Array.isArray(sources) || !Array.isArray(member.sources)) return [];
  if (profile.pid && profile.pid !== member.legacy_person_id && profile.pid !== member.person_id) return [];
  const current = member.electorates?.filter(s => s.current);
  if (current?.length !== 1) return [];
  const { jurisdiction, chamber, as_of } = current[0];
  if (!profile.states?.includes(jurisdiction) || !profile.chambers?.includes(chamber) ||
      !['nsw', 'vic'].includes(jurisdiction) || ![jurisdiction + '_la', jurisdiction + '_lc'].includes(chamber)) return [];
  if (!rosterDate(as_of)) return [];
  const house = chamber.endsWith('_la') ? 'Legislative Assembly' : 'Legislative Council';
  const matches = sources.filter(s => s?.source_id && member.sources.includes(s.source_id) &&
    s.fetched_at === as_of && typeof s.label === 'string' && s.label.startsWith(house + ' ') &&
    (jurisdiction === 'nsw' ? /^https:\/\/www\.parliament\.nsw\.gov\.au\/[^?#]+\.pdf$/i.test(s.url)
      : s.url === 'https://www.parliament.vic.gov.au/members/'));
  if (matches.length !== 1) return [];
  const links = [{label: matches[0].label, href: matches[0].url}];
  if (jurisdiction === 'vic' && /^https:\/\/www\.parliament\.vic\.gov\.au\/members\/[a-z0-9-]+\/$/.test(member.source_url)) {
    links.push({label: 'Victorian Parliament profile', href: member.source_url});
  }
  return links;
}

/** Their current seats, else every seat the file records: name, address and house. */
export function memberSeats(person) {
  const seats = person?.electorates || [];
  const current = seats.filter((e) => e.current);
  return (current.length ? current : seats).map((e) => ({ name: e.name, href: e.url, chamber: CHAMBERS[e.chamber] || '' }));
}
