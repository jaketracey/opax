// Surname prints folded into their person (scripts/roster_fold.py): the person's row holds the
// print in `prints`, the old /subject/person/<surname> address reads as the person, and the
// person's speech searches also cover the print. Fixture rows are the public Shoebridge record.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { printSpeakers, splitPerson, splitSpeakers, scopedCollaborators } from '../public/speech-attribution.js';

const bundle = await build({ entryPoints: [new URL('../src/person-slug.ts', import.meta.url).pathname], bundle: true, write: false, platform: 'node', format: 'esm' });
const { personIndex } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));

const david = { name: 'David Shoebridge', speeches: 6418, party: 'Greens', states: ['nsw', 'federal'],
  chambers: ['nsw_lc', 'senate', 'senate_committee', 'joint_committee'], first: 2015, last: 2026, pid: '11010',
  current: true, party_now: 'Greens', prints: ['Shoebridge'] };
const roster = [david, { name: 'Tony Abbott', speeches: 5878, party: 'Liberal', states: ['federal'], chambers: ['representatives'] }];

// The six evidence-reviewed state spelling folds (roster_fold.twin_target),
// not semantic name aliases. Keep this finite: any other full-name print still
// needs a verified id, and committee identity never takes this path.
const reviewedStateTwins = new Map([
  ["D O'Brien", {name: 'D O’Brien', state: 'vic', chamber: 'vic_la'}],
  ["M O'Brien", {name: 'M O’Brien', state: 'vic', chamber: 'vic_la'}],
  ['Hugh Mcdermott', {name: 'Hugh McDermott', state: 'nsw', chamber: 'nsw_la'}],
  ['Jodi Mckay', {name: 'Jodi McKay', state: 'nsw', chamber: 'nsw_la'}],
  ["D'Ambrosio", {name: 'D’Ambrosio', state: 'vic', chamber: 'vic_la', full: "Lily D'Ambrosio"}],
  ['Scot Macdonald', {name: 'Scot MacDonald', state: 'nsw', chamber: 'nsw_lc'}],
]);
const spelling = name => name.replace(/[‘’]/g, "'").toLowerCase();
function assertPrintIdentity(p, print) {
  const twin = reviewedStateTwins.get(print);
  if (twin) {
    assert.equal(p.name, twin.name);
    assert.equal(spelling(print), spelling(p.name));
    assert.deepEqual(p.states, [twin.state]);
    assert.deepEqual(p.chambers, [twin.chamber]);
    if (twin.full) assert.equal(p.full, twin.full);
  } else {
    if (print.includes(' ')) assert.ok(p.pid, `${print} is a full-name print folded without a verified id`);
    assert.ok(p.name.includes(' '), `${p.name} is a full name`);
  }
  if (p.chambers.includes('senate_committee')) assert.ok(p.pid, `${p.name} took committee speeches without an id`);
}

test('a folded print reads as its person: the old surname address resolves to the full name and its slug', () => {
  const { byName, byFold, bySlug, slugOf } = personIndex(roster);
  assert.equal(byFold.get('shoebridge')?.name, 'David Shoebridge');
  assert.equal(byName.has('Shoebridge'), false);
  assert.equal(bySlug.has('shoebridge'), false, 'the print has no address of its own');
  assert.equal(slugOf.get('David Shoebridge'), 'david-shoebridge');
});

test("a person's speech names are the name and the prints; nobody else gains any", () => {
  assert.deepEqual(printSpeakers(david), ['David Shoebridge', 'Shoebridge']);
  assert.deepEqual(printSpeakers(roster[1]), []);
  assert.deepEqual(printSpeakers({ ...david, speech_scope: { state: 'nsw', chamber: 'nsw_lc' } }), [], 'a witness split keeps its own scope');
  assert.deepEqual(splitSpeakers(david), [], 'prints are not a witness split');
  assert.equal(splitPerson(roster, 'Shoebridge')?.name, 'David Shoebridge');
  assert.equal(splitPerson([david, { ...david, name: 'Other Shoebridge' }], 'Shoebridge'), null, 'two holders: fail closed');
  const filter = { field: { and: [{ prop: 'label', labelset: 'kind', label: 'speech' }, { prop: 'origin_collaborator', collaborator: 'David Shoebridge' }] } };
  assert.deepEqual(scopedCollaborators(filter, { speakers: printSpeakers(david) }), { field: { and: [
    { prop: 'label', labelset: 'kind', label: 'speech' },
    { or: [{ prop: 'origin_collaborator', collaborator: 'David Shoebridge' }, { prop: 'origin_collaborator', collaborator: 'Shoebridge' }] },
  ] } });
});

test('the Worker searches, asks, briefs and topic counts read a folded person through their prints', () => {
  const worker = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8');
  assert.match(worker, /async function speakerPrints\(/);
  // /api/search, ask bodies, the person overview and person topics all widen the collaborator clause.
  assert.ok((worker.match(/speakerPrints\(env, /g) || []).length >= 3, 'search, ask and topics resolve prints');
  assert.match(worker, /prints\.length \? scopedCollaborators\(base,\{speakers:prints\}\)/, 'the person overview reads prints');
});

test('the client opens the person for a folded print rather than an empty surname page', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /const foldedInto = \(await loadParliamentarians\(\)\)\?\.people\?\.find\(p => \(p\.prints \|\| \[\]\)\.some/);
});

test('the shipped roster: Shoebridge is David Shoebridge, and every print is one person with a verified committee identity', () => {
  const people = JSON.parse(readFileSync(new URL('../public/parliamentarians.json', import.meta.url), 'utf8')).people;
  assert.equal(people.some(p => p.name === 'Shoebridge'), false);
  const row = people.find(p => p.name === 'David Shoebridge');
  assert.deepEqual(row.prints, ['Shoebridge']);
  assert.equal(row.pid, '11010');
  const names = new Set(people.map(p => p.name)), seen = new Set();
  for (const p of people) for (const print of p.prints || []) {
    assert.equal(names.has(print), false, `${print} is folded and still a row`);
    assert.equal(seen.has(print), false, `${print} is folded into two people`);
    seen.add(print);
    assertPrintIdentity(p, print);
  }
  assert.deepEqual([...reviewedStateTwins.keys()].filter(print => !seen.has(print)), [], 'every reviewed spelling fold is installed');
});

test('spelling-fold identity checks reject unreviewed names, foreign chambers and missing full-name evidence', () => {
  const state = {name: 'Hugh McDermott', states: ['nsw'], chambers: ['nsw_la']};
  assertPrintIdentity(state, 'Hugh Mcdermott');
  assert.throws(() => assertPrintIdentity({...state, name: 'Someone Else'}, 'Hugh Mcdermott'));
  assert.throws(() => assertPrintIdentity({...state, states: ['federal']}, 'Hugh Mcdermott'));
  assert.throws(() => assertPrintIdentity({...state, chambers: ['senate_committee']}, 'Hugh Mcdermott'));
  assert.throws(() => assertPrintIdentity(state, 'Unreviewed Fullname'));
  assert.throws(() => assertPrintIdentity(state, 'Hugh MCDERMOTT'));
  assert.throws(() => assertPrintIdentity({name: 'D’Ambrosio', states: ['vic'], chambers: ['vic_la']}, "D'Ambrosio"));
});

test('the shipped roster: one row per verified person id, the other printed names folded into it', () => {
  const people = JSON.parse(readFileSync(new URL('../public/parliamentarians.json', import.meta.url), 'utf8')).people;
  const byId = new Map();
  for (const p of people) if (p.pid) {
    assert.equal(byId.has(p.pid), false, `${p.pid} is held by ${byId.get(p.pid)?.name} and ${p.name}`);
    byId.set(p.pid, p);
  }
  // Public office holders the audit found split across two profiles (portal audit F2).
  for (const [name, print] of [['Mark Butler', 'Mark Christopher Butler'], ['Bob Katter', 'Katter Bob Jnr'],
    ['Bob Baldwin', 'Robert Baldwin'], ["Brendan O'Connor", 'Brendan O’Connor'], ["Deborah O'Neill", "Deb O'Neill"]]) {
    const row = people.find(p => p.name === name);
    assert.ok(row?.prints?.includes(print), `${print} is folded into ${name}`);
    assert.equal(people.some(p => p.name === print), false, `${print} is no longer a row of its own`);
  }
});
