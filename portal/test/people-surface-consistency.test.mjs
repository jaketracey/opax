import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const built = await build({ stdin: { contents: "export { findPeople } from './src/tools/speech-data'; export { peopleWithReference, resolveRosterName } from './src/tools/reference-people'; export { memberProfile } from './src/tools/mcp-people';", resolveDir: new URL('../', import.meta.url).pathname }, bundle: true, write: false, platform: 'node', format: 'esm' });
const { findPeople, peopleWithReference, resolveRosterName, memberProfile } = await import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64'));
const asset = async path => readFile(new URL('../public' + path, import.meta.url), 'utf8').then(JSON.parse);
const deps = { asset, kb: async () => { throw Error('No corpus read needed'); }, origin: 'https://opax.com.au' };

test('catalogue-only names resolve without splitting an existing verified speech identity', async () => {
  const raw = (await asset('/parliamentarians.json')).people;
  const people = await peopleWithReference(deps, raw);
  assert.equal(people.filter(p => p.pid === '11064').length, 1);
  assert.equal(raw.find(p => p.name === 'Gatenby').aliases, undefined, 'published roster is not mutated');
  const chris = (await findPeople(deps, { name: 'Chris Gatenby' })).data.people[0];
  assert.equal(chris.name, 'Gatenby', 'speech filters retain the indexed name');
  assert.equal(chris.speeches_indexed, 31);
  assert.equal(chris.current, true);
  assert.ok(chris.chambers.includes('senate'));
  const { confidence: _fullConfidence, ...fullProfile } = chris;
  const { confidence: _surnameConfidence, ...surnameProfile } = (await findPeople(deps, { name: 'Gatenby' })).data.people[0];
  assert.deepEqual(surnameProfile, fullProfile);
  const maree = (await findPeople(deps, { name: 'Maree Edwards' })).data.people[0];
  assert.equal(maree.name, 'Maree Edwards');
  assert.equal(maree.speeches_indexed, null, 'no speech count is invented from a service record');
  assert.equal(maree.current, false, 'a former member: the seat catalogue gives Bendigo West to the member elected in November 2026');
  assert.deepEqual([maree.party, maree.party_as_of], ['Labor', '2026-09-09']);
});

test('a member elected in November 2026 is a sitting member with a dated party, and a close roster name never stands in for them', async () => {
  const adams = (await findPeople(deps, { name: 'Natalie Adams' })).data.people[0];
  assert.deepEqual([adams.name, adams.current, adams.party, adams.party_as_of, adams.speeches_indexed], ['Natalie Adams', true, 'One Nation', '2026-12-24', null]);
  assert.deepEqual(adams.chambers, ['vic_lc']);
  // "Natalie Adam" is one letter away on the roster; the exact catalogue name wins.
  const near = [{ name: 'Natalie Adam', speeches: 5 }];
  assert.equal((await resolveRosterName(deps, 'Natalie Adams', near)).candidates[0].person.name, 'Natalie Adams');
  assert.equal((await resolveRosterName(deps, 'Natalie Adam', near)).candidates[0].person.name, 'Natalie Adam');
});

test('MCP name and slug lookups agree for the people also published on the person pages', async () => {
  for (const [name, slug, expectedName] of [['Maree Edwards', 'maree-edwards', 'Maree Edwards'], ['Chris Gatenby', 'chris-gatenby', 'Gatenby']]) {
    const byName = await memberProfile.handler(deps, { name });
    const bySlug = await memberProfile.handler(deps, { slug });
    assert.equal(byName.match, 'matched');
    assert.equal(byName.items[0].name, expectedName);
    assert.deepEqual(bySlug.items, byName.items);
    if (name === 'Maree Edwards') {
      assert.equal(byName.items[0].current, null);
      assert.equal(byName.items[0].speeches_indexed, null);
    }
  }
});

test('MCP retains the dated party provenance Ask and the person page publish', async () => {
  for (const [name, party, date] of [['Sheena Watt', 'Labor', '2026-12-24'], ['Tania Mihailuk', 'Independent', '2026-09-25'], ['Darren Cheeseman', 'Independent', '2026-09-09']]) {
    const ask = (await findPeople(deps, { name })).data.people[0];
    const mcp = await memberProfile.handler(deps, { name });
    assert.deepEqual([ask.party, ask.party_as_of], [party, date]);
    assert.equal(mcp.items[0].party, party);
    assert.ok(mcp.notes.some(note => note.includes(name) && note.includes(party) && note.includes(date)), name);
    assert.equal('party_as_of' in mcp.items[0], false, 'existing MCP shape is preserved');
  }
});

test('Maree Edwards MCP notes describe the dated party without implying a current membership', async () => {
  for (const lookup of [{ name: 'Maree Edwards' }, { slug: 'maree-edwards' }]) {
    const profile = await memberProfile.handler(deps, lookup);
    assert.equal(profile.items[0].current, null);
    assert.equal(profile.items[0].party, 'Labor');
    assert.ok(profile.notes.includes('Maree Edwards: party recorded as Labor, parliamentary roster as at 2026-09-09.'));
    assert.ok(!profile.notes.some(note => note.includes('Maree Edwards: party is')));
  }
});

test('unavailable or invalid references preserve the original speech roster', async () => {
  const people = [{ name: 'Jane Fixture', speeches: 5 }];
  for (const asset of [async () => { throw Error('unavailable'); }, async () => null,
    async () => ({ release_id: 'abc', people_url: '/elsewhere.json' })]) {
    assert.equal(await peopleWithReference({ ...deps, asset }, people), people);
  }
});

test('a catalogue reference cannot choose between two roster owners of the same ID', async () => {
  const people = [{ name: 'J Fixture', pid: '1234', speeches: 5 }, { name: 'Other Fixture', pid: '1234', speeches: 8 }];
  const asset = async path => path === '/electorates/manifest.json'
    ? { release_id: 'abcdef', people_url: '/electorates/releases/abcdef/people.json' }
    : { people: [{ name: 'Jamie Fixture', legacy_person_id: '1234', electorates: [{ current: true, name: 'Fixture Bay', jurisdiction: 'nsw', chamber: 'nsw_la' }] }] };
  const supplemented = await peopleWithReference({ ...deps, asset }, people);
  assert.deepEqual(supplemented, people);
  assert.ok(supplemented.every(p => p.aliases === undefined));
});
