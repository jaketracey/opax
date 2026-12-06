#!/usr/bin/env node
/** Offline, repeatable people/party/seat join inventory. No database or network.
 * node scripts/audit_people_surfaces.mjs [--public portal/public] [--output file.json]
 * Candidates are evidence for review, not permission to merge identities.
 */
import {readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {referenceOnlyPeople, rosterFold, rosterProfileParty, rosterSeatParty} from '../portal/public/roster-party.js';

const groups = (rows, key) => {
  const out = new Map();
  for (const row of rows) {
    const k = key(row);
    if (k) out.set(k, [...(out.get(k) || []), row]);
  }
  return [...out].filter(([, values]) => values.length > 1);
};

export function auditPeople(publicRoot) {
  const read = path => JSON.parse(readFileSync(resolve(publicRoot, path.replace(/^\//, '')), 'utf8'));
  const roster = read('parliamentarians.json').people;
  const manifest = read('electorates/manifest.json');
  const index = read(manifest.index_url).electorates;
  const reference = read(manifest.people_url).people;
  const bundle = read(manifest.reference_url);
  const lists = read('data/roster-list-parties.json').observations;
  const dated = roster.flatMap(person => {
    const party = rosterProfileParty(person, index, lists);
    return party ? [{name: person.name, before: person.party_now || person.party || null, ...party}] : [];
  });
  const idConflicts = roster.flatMap(person => (person.representation || []).flatMap(seat =>
    index.filter(s => s.jurisdiction === seat.jurisdiction && s.chamber === seat.chamber && rosterFold(s.name) === rosterFold(seat.electorate))
      .flatMap(s => s.representatives.filter(r => rosterFold(r.person?.name) === rosterFold(person.name) && person.pid && r.person?.legacy_person_id && person.pid !== r.person.legacy_person_id)
        .map(r => ({name: person.name, roster_id: person.pid, seat_id: r.person.legacy_person_id, chamber: s.chamber})))));
  const splitServices = roster.flatMap(person => {
    const named = reference.filter(p => rosterFold(p.name) === rosterFold(person.name));
    const identified = named.filter(p => p.legacy_person_id === person.pid && person.pid);
    return named.length > 1 && identified.length === 1 && identified[0].electorates.some(s => s.periods?.length)
      ? [{name: person.name, id: person.pid, named_records: named.length, service_periods: identified[0].electorates.flatMap(s => s.periods || []).length}] : [];
  });
  const duplicateNames = groups(roster, p => rosterFold(p.name)).map(([name, rows]) => ({name, prints: rows.map(p => p.name)}));
  const duplicateIds = groups(roster, p => p.pid).map(([pid, rows]) => ({pid, names: rows.map(p => p.name)}));
  const missingSeats = roster.filter(p => p.current && !p.representation?.length).map(p => p.name);
  const referenced = new Set([...bundle.terms.map(t => t.person_id), ...bundle.rosters.flatMap(r => r.members.map(m => m.person_id)), ...bundle.contests.flatMap(c => c.candidates.map(x => x.person_id).filter(Boolean))]);
  const catalogNames = groups(bundle.people, p => p.jurisdiction + '|' + rosterFold(p.name));
  return {
    release_id: manifest.release_id,
    counts: {roster: roster.length, current: roster.filter(p => p.current).length, electorates: index.length,
      catalogue_people: bundle.people.length, duplicate_roster_ids: duplicateIds.length, duplicate_roster_names: duplicateNames.length,
      current_without_recorded_seat: missingSeats.length, dated_party_profiles: dated.length,
      dated_seat_supersedes_historical_party: dated.filter(p => p.before).length,
      reference_only_names: referenceOnlyPeople(roster, reference).length,
      cross_namespace_seat_ids: idConflicts.length, service_id_name_collisions: splitServices.length,
      same_jurisdiction_catalogue_name_groups: catalogNames.length,
      multiple_referenced_catalogue_name_groups: catalogNames.filter(([, rows]) => rows.filter(p => referenced.has(p.person_id)).length > 1).length},
    duplicate_roster_ids: duplicateIds, duplicate_roster_names: duplicateNames, current_without_recorded_seat: missingSeats,
    dated_party_corrections: dated.filter(p => p.before), dated_party_profiles: dated,
    reference_only_names: referenceOnlyPeople(roster, reference).map(({person, seats}) => ({name: person.name, id: person.legacy_person_id || person.person_id, seats})),
    cross_namespace_seat_ids: idConflicts, service_id_name_collisions: splitServices,
    notes: ['A historical party is retained in raw data; dated presentation is computed by rosterProfileParty.',
      'Different jurisdiction ID namespaces and unused catalogue seeds are review candidates, not proven different people.',
      'current means the published roster observation, not a live source check. Blocked sources were not fetched.'],
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = name => { const i = process.argv.indexOf(name); return i < 0 ? null : process.argv[i + 1]; };
  const result = auditPeople(resolve(arg('--public') || new URL('../portal/public', import.meta.url).pathname));
  const output = arg('--output');
  if (output) writeFileSync(output, JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(output ? result.counts : result, null, 2));
}
