import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { profileHTML } from '../public/electorates.js';
import { workerFetch } from './helpers/worker-fetch.mjs';

const compiled = await build({ stdin: {
  contents: "export {memberProfile} from './src/tools/mcp-people'; export {findPeople, seatText} from './src/tools/speech-data'",
  resolveDir: new URL('../', import.meta.url).pathname,
}, bundle: true, write: false, platform: 'node', format: 'esm' });
const { memberProfile, findPeople, seatText } = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'));

const representatives = ['First Member', 'Second Member'].map((name, i) => ({ person_id: String(i), person: { name } }));
const seat = {
  electorate_id: 'example', name: 'Example Bay', url: '/subject/electorate/example-bay', slug: 'example-bay',
  jurisdiction: 'nsw', state_code: 'nsw', chamber: 'nsw_lc', status: 'current', election_count: 0,
  representation_status: 'verified', representation_as_of: '2026-09-25', representatives, capacity: 3,
};
const detail = {
  ...seat, people: {}, sources: {}, relations: [], boundaries: [], elections: [], demographics: [], terms: [],
  rosters: [{ as_of: seat.representation_as_of, members: representatives, complete: true }],
};
const manifest = { release_id: 'abcdef', index_url: '/electorates/releases/abcdef/index.json', people_url: '/electorates/releases/abcdef/people.json' };
const assets = {
  '/electorates/manifest.json': manifest, [manifest.people_url]: { people: [] }, '/parliamentarians.json': { people: [] },
  [manifest.index_url]: { electorates: [
    seat,
    { ...seat, jurisdiction: 'federal', chamber: 'senate', capacity: 2, slug: 'senate-example-bay', url: '/subject/electorate/senate-example-bay' },
    { ...seat, name: 'The Entrance', chamber: 'nsw_la', capacity: 1, representatives: representatives.slice(0, 1), slug: 'the-entrance', url: '/subject/electorate/the-entrance' },
  ] },
};
const env = { origin: 'https://opax.test', asset: async path => assets[path] ?? null };
const note = 'The 25 Sep 2026 roster lists 2 members for 3 seats. It does not confirm a current vacancy.';

test('a dated roster can be verified and still name fewer members than seats', () => {
  for (const on of ['', seat.representation_as_of]) {
    const html = profileHTML(detail, on);
    assert.ok(html.includes(note));
    assert.ok(html.indexOf(note) < html.indexOf('First Member'));
    assert.ok(html.indexOf('ui-source') < html.indexOf('First Member'));
    assert.doesNotMatch(html, /Current members|Vacant at this observation/);
    assert.equal((html.match(/class="ui-byline-name"/g) ?? []).length, 2);
  }
  const unknown = profileHTML(detail, '2026-09-26');
  assert.match(unknown, /No confirmed representative for this date/);
  assert.doesNotMatch(unknown, /First Member|current vacancy/);
  for (const patch of [{ capacity: 2 }, { capacity: 1 }, { capacity: null }, { representation_status: 'unknown' },
    { representation_as_of: '2026-02-29' }, { representatives: [] }]) {
    assert.doesNotMatch(profileHTML({ ...detail, ...patch }), /current vacancy/);
  }
});

test('the server puts the roster date and coverage before the first name', async () => {
  const response = await workerFetch(seat.url, {}, {}, { assets });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.ok(html.includes(note));
  assert.ok(html.indexOf(note) < html.indexOf('First Member'));
});

test('the profile tool scopes the note to the returned chamber and keeps the source status', async () => {
  const ask = jurisdiction => memberProfile.handler(env, { electorate: seat.name, jurisdiction });
  const council = await ask('nsw');
  assert.equal(council.items[0].representation_status, 'verified');
  assert.equal(council.items[0].representatives.length, 2);
  assert.ok(council.notes.some(n => n.includes('NSW Legislative Council') && n.includes(note)));
  assert.ok(!(await ask('federal')).notes.some(n => n.includes(note)));
});

test('Ask gives the same warning with the seat evidence, without asserting current membership', async () => {
  const result = await findPeople(env, { name: 'Who is the state member for Example Bay?' });
  const [council] = result.data.seats;
  assert.equal(council.members.length, 2);
  assert.ok(seatText(council).includes(note));
  assert.ok(result.notes.some(n => n.includes(note)));
  assert.doesNotMatch(result.notes.join(' '), /use these current members/);
});

test('plural questions distinguish the Senate from state members and keep unqualified choices', async () => {
  const seats = async name => (await findPeople(env, { name })).data.seats ?? [];
  const council = await seats('Who are the state members for Example Bay?');
  assert.deepEqual(council.map(s => s.chamber), ['nsw_lc']);
  assert.equal(council[0].coverage, note);
  const senate = await seats('Who are the current senators for Example Bay?');
  assert.deepEqual(senate.map(s => s.chamber), ['senate']);
  assert.equal(senate[0].coverage, undefined);
  assert.deepEqual((await seats('Who are the members for Example Bay?')).map(s => s.chamber).sort(), ['nsw_lc', 'senate']);
  assert.deepEqual(await seats('Who are the state senators for Example Bay?'), []);
});

test('a different date on a direct link cannot inherit the latest names in server HTML', async () => {
  const response = await workerFetch(seat.url + '?asof=2026-09-26', {}, {}, { assets });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.ok(!html.includes(note));
  assert.ok(!html.includes('First Member'));
});

test('a leading article can be part of the electorate name', async () => {
  for (const name of ['Who is the state member for The Entrance?', 'Member for the district of The Entrance']) {
    const result = await findPeople(env, { name });
    assert.deepEqual(result.data.seats?.map(s => s.electorate), ['The Entrance']);
  }
  const byDistrict = await findPeople(env, { name: 'Who are the members for the Example Bay district?' });
  assert.equal(byDistrict.data.seats?.length, 2);
});
