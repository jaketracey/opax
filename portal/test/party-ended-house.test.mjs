// A party page never lists a member as sitting once their house has ended, even before its election is
// held. The Victorian Legislative Assembly expired on 3 November 2026 and the Legislative Council ended
// with it; the election is on 28 November. From 3 November a Victorian member is on the roster of its
// date, neither sitting nor former (party-page.js partyMembers, scripts/build_party_index.mjs ENDED_HOUSES).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {partyMembers, partyMembersHTML, canonicalPartyPages, PARTY_MONEY_PATHS} from '../public/party-page.js';
import {departedMembers, withEndedHouses, ENDED_HOUSES, partyIndexFile} from '../../scripts/build_party_index.mjs';

const publicJson = async path => JSON.parse(await readFile(new URL(`../public/${path.replace(/^\//, '')}`, import.meta.url), 'utf8'));
const h = {esc: s => String(s ?? ''), photoUrlFor: () => '', personUrl: () => '/subject/person', partyChipHTML: () => '', yearSpan: () => '', stateName: s => s, sourceLineHTML: () => '', same: (a, b) => a === b};
const member = (name, jurisdiction, chamber, as_of, next_election) => ({name, pid: null, jurisdiction, chamber, electorate: 'Fixture', as_of, next_election});

test('the reviewed table names the Victorian Assembly and Council, ended 3 November 2026', () => {
  assert.deepEqual(ENDED_HOUSES, [{jurisdiction: 'vic', chambers: ['vic_la', 'vic_lc'], ended: '2026-11-03'}]);
});

test('a seat-roster entry gains house_ended only for a house that ended after the roster\'s date', () => {
  const out = withEndedHouses({Fixture: [member('Ada Vale', 'vic', 'vic_la', '2026-09-09', '2026-11-28'), member('Bo Reed', 'vic', 'vic_lc', '2026-09-09', '2026-11-28'),
    member('Cy Nash', 'sa', 'sa_lc', '2026-11-13', '2030-03-16'), member('Di Moss', 'vic', 'vic_la', '2026-12-15', null)]});
  assert.deepEqual(out.Fixture.map(m => m.house_ended ?? null), ['2026-11-03', '2026-11-03', null, null]);
});

test('a member of an ended house sits until the day it ended, then is on the roster of its date: not sitting, not former', () => {
  const roster = {people: [{name: 'Ada Vale', states: ['vic'], chambers: ['vic_la']}, {name: 'Cy Nash', states: ['sa'], chambers: ['sa_lc']}]};
  const divisions = {seat_rosters: withEndedHouses({Fixture: [member('Ada Vale', 'vic', 'vic_la', '2026-09-09', '2026-11-28'), member('Cy Nash', 'sa', 'sa_lc', '2026-11-13', '2030-03-16')]})};
  const on = today => partyMembers('Fixture', {roster, divisions, today, same: (a, b) => a === b});
  assert.deepEqual(on('2026-11-02').current.map(m => m.name).sort(), ['Ada Vale', 'Cy Nash']);
  for (const today of ['2026-11-03', '2026-11-16', '2026-11-28', '2026-12-20']) {
    const members = on(today);
    assert.deepEqual(members.current.map(m => m.name), ['Cy Nash'], today);
    const ada = members.former.find(m => m.name === 'Ada Vale');
    assert.equal(ada.seat_roster.stale, true, today);
    assert.equal(ada.seat_roster.house_ended, '2026-11-03');
    const html = partyMembersHTML('Fixture', members, h);
    const sitting = html.slice(html.indexOf('Sitting members across all parliaments'), html.indexOf('On the parliamentary roster as at'));
    assert.ok(sitting.includes('Cy Nash') && !sitting.includes('Ada Vale'), today);
    assert.ok(html.slice(html.indexOf('On the parliamentary roster as at 9 Sep 2026')).includes('Ada Vale'), today);
    assert.doesNotMatch(html, /Former members/, today);
  }
});

test('every party page on the published data: the 61st Parliament sits, and a member who left is on the roster of 9 September', async () => {
  const roster = await publicJson('parliamentarians.json'), divisions = await publicJson('graph/party-members.json');
  assert.deepEqual(divisions.seat_rosters, partyIndexFile().seat_rosters, 'the committed index carries what the build writes');
  const victorian = Object.values(divisions.seat_rosters).flat().filter(m => m.jurisdiction === 'vic');
  const seated = victorian.filter(m => m.as_of === '2026-12-24'), left = victorian.filter(m => m.as_of === '2026-09-09');
  assert.deepEqual([seated.length, left.length, victorian.length], [128, 80, 208]);
  assert.ok(seated.every(m => !m.house_ended && m.next_election === '2030-11-30'));
  assert.ok(left.every(m => m.house_ended === '2026-11-03' && m.next_election === '2026-11-28'));
  // Nobody is both, and a member who changed seats is listed once, in the new one.
  assert.equal(new Set(victorian.map(m => m.name)).size, 208);
  assert.deepEqual(victorian.filter(m => ['Nick McGowan', 'Ryan Batchelor'].includes(m.name)).map(m => m.electorate).sort(), ['North-Eastern Metropolitan', 'Ringwood']);
  const pages = canonicalPartyPages({money: await Promise.all(PARTY_MONEY_PATHS.map(path => publicJson(path).catch(() => null))), roster, divisions});
  const gone = new Set(left.map(m => m.name)), sitting = new Set(), stale = new Set();
  for (const page of pages) {
    const now = partyMembers(page.label, {roster, divisions, today: '2026-12-25'});
    for (const m of now.current) {
      assert.ok(!gone.has(m.name), `${m.name} is listed as sitting for ${page.label}`);
      if (m.seat_roster?.as_of === '2026-12-24') sitting.add(m.name);
    }
    for (const m of now.former) if (m.seat_roster?.stale && gone.has(m.name)) stale.add(m.name);
  }
  assert.deepEqual([sitting.size, stale.size], [128, 80]);
});

test('departedMembers: the last list before the new parliament, for those on neither of its houses\' lists', () => {
  const windows = {vic_la: {start: '2026-11-28', end: '2030-11-30'}, vic_lc: {start: '2026-11-28', end: '2030-11-30'}}, elections = {vic: ['2022-11-26', '2026-11-28']};
  const o = (name, chamber, as_of, party = 'Fixture', electorate = 'Seat of ' + name) => ({basis: 'official list', name, aliases: [], jurisdiction: 'vic', chamber, electorate, party, as_of});
  const people = ['Ada Vale', 'Bo Reed', 'Cy Nash', 'Di Moss'].map(name => ({name, states: ['vic'], chambers: ['vic_la', 'vic_lc']}));
  const old = [o('Ada Vale', 'vic_la', '2022-12-20'), o('Ada Vale', 'vic_la', '2026-09-09', 'Other'), o('Bo Reed', 'vic_la', '2026-09-09'), o('Cy Nash', 'vic_la', '2026-09-09'), o('Eve Hart', 'vic_la', '2026-09-09')];
  const fresh = [o('Bo Reed', 'vic_lc', '2026-12-24'), o('Di Moss', 'vic_la', '2026-12-24'), o('Cy Nash', 'vic_la', '2026-12-24')];
  const reference = [{name: 'Eve Hart', person_id: 'person_e', electorates: [{chamber: 'vic_la', current: false}]}];
  const out = departedMembers(people, [...old, ...fresh], windows, elections, reference);
  // Bo Reed moved to the other house and Cy Nash was returned; Eve Hart has no roster row.
  assert.deepEqual(Object.entries(out).flatMap(([party, list]) => list.map(m => [party, m.name, m.as_of, m.next_election, m.reference ?? false])),
    [['Fixture', 'Eve Hart', '2026-09-09', '2026-11-28', true], ['Other', 'Ada Vale', '2026-09-09', '2026-11-28', false]]);
  // Without the new parliament's list nobody is known to have left.
  assert.deepEqual(departedMembers(people, old, windows, elections, reference), {});
});
