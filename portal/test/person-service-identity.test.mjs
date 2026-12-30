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

test('Senate service retains the interruption for both a returning and a former senator', async () => {
  const roster = await read('/parliamentarians.json');
  for (const [pid, expected] of [
    ['10830', [['2014-07-01', '2017-11-14', false], ['2019-07-01', null, true]]],
    ['10904', [['2017-12-22', '2019-06-30', false], ['2019-11-14', '2023-01-16', false]]],
  ]) {
    const [periods] = await personService(deps, [roster.people.find(p => p.pid === pid)]);
    assert.deepEqual(periods.map(p => [p.start, p.end, p.ongoing]), expected, pid);
    assert.ok(periods.every(p => p.chamber === 'senate' && p.url === 'https://handbook.aph.gov.au/'));
  }
});

test('an office change keeps service continuous and an exclusive end becomes the last covered day', async () => {
  const person = { pid: '42', name: 'Example Senator', chambers: ['senate'] };
  const member = { ...person, chamber: 'senate', from: '2018-07-01', to: null, sitting: true, spells: [
    ['2021-07-01', null, 'Senator'],
    ['2018-07-01', '2019-05-01', 'Senator'],
    ['2019-05-01', '2020-03-01', 'Minister'],
  ] };
  const local = { asset: async path => path === '/pay.json' ? { people: { x: member } } : null };
  const [periods] = await personService(local, [person]);
  assert.deepEqual(periods.map(p => [p.start, p.end, p.ongoing]), [
    ['2018-07-01', '2020-02-29', false], ['2021-07-01', null, true],
  ]);
  assert.deepEqual(await personService(local, [{ ...person, pid: '420' }]), [[]]);
  assert.deepEqual(await personService(local, [{ ...person, chambers: ['representatives', 'senate'] }]), [[]]);
});
