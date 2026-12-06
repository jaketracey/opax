import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const out = await build({ entryPoints: [new URL('../src/person-service.ts', import.meta.url).pathname], bundle: true, write: false, platform: 'node', format: 'esm' });
const { personService } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const publicDir = new URL('../public/', import.meta.url);
const read = async path => JSON.parse(await readFile(new URL(path.replace(/^\//, ''), publicDir), 'utf8'));
const deps = { origin: 'https://fixture.invalid', asset: read };

test('verified federal ids retain service when the state record has the same name', async () => {
  const roster = await read('/parliamentarians.json');
  for (const [name, pid, seat, start, end] of [
    ['Darren Cheeseman', '10117', 'Corangamite', '2007-11-24', '2013-09-07'],
    ['Chris Crewther', '10879', 'Dunkley', '2016-07-02', '2019-05-18'],
    ['Janelle Saffin', '10555', 'Page', '2007-11-24', '2013-09-07'],
  ]) {
    const person = roster.people.find(p => p.name === name);
    assert.equal(person.pid, pid);
    const [service] = await personService(deps, [person]);
    assert.ok(service.some(s => s.jurisdiction === 'federal' && s.electorate === seat && s.start === start && s.end === end), name);
  }
});

test('id matching is exact; unresolved duplicate names fail closed', async () => {
  const manifest = { release_id: 'abcdef', people_url: '/electorates/releases/abcdef/people.json' };
  const seat = { jurisdiction: 'federal', chamber: 'representatives', name: 'Example', periods: [{ start: '2000-01-01', end: '2001-01-01' }] };
  const people = [
    { name: 'Example Member', legacy_person_id: '10', electorates: [seat] },
    { name: 'Example Member', legacy_person_id: '100', electorates: [] },
  ];
  const local = { asset: async path => path.endsWith('manifest.json') ? manifest : path.endsWith('people.json') ? { people } : null };
  assert.equal((await personService(local, [{ name: 'Example Member', pid: '10' }]))[0].length, 1);
  assert.deepEqual(await personService(local, [{ name: 'Example Member', pid: '1' }]), [[]]);
  assert.deepEqual(await personService(local, [{ name: 'Example Member' }]), [[]]);
  people.push({ name: 'Unrelated Name', legacy_person_id: '10', electorates: [seat] });
  assert.deepEqual(await personService(local, [{ name: 'Example Member', pid: '10' }]), [[]]);
});
