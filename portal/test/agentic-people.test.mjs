import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const load = async entry => {
  const out = await build({ entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, write: false, platform: 'node', format: 'esm' });
  return import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
};
const [{ findPeople, runTool }, { resolvePersonName }, roster] = await Promise.all([
  load('../src/agentic-tools.ts'), load('../src/person-name-matching.ts'),
  readFile(new URL('../public/parliamentarians.json', import.meta.url), 'utf8').then(JSON.parse),
]);
const depsFor = people => ({
  origin: 'https://fixture.invalid',
  asset: async path => { assert.equal(path, '/parliamentarians.json'); return { people }; },
  kb: async () => { throw new Error('Name resolution must use the roster only'); },
});
const deps = depsFor(roster.people);
test('find_people keeps the exact Panopoulos speech row despite the Mirabella alias', async () => {
  const result = await findPeople(deps, {name: 'Sophie Panopoulos'});
  assert.equal(result.data.match_status, 'matched');
  assert.equal(result.data.people[0].name, 'Sophie Panopoulos');
  assert.equal(result.data.people[0].speeches_indexed, 147);
  assert.equal(result.data.clarification, undefined);
});
const person = (name, pid, speeches = 1) => ({ name, pid, speeches, states: ['federal'], chambers: ['senate'] });
const resolved = (result, name) => {
  assert.equal(result.ok, true);
  assert.equal(result.data.match_status, 'matched');
  assert.deepEqual(result.data.people.map(p => p.name), [name]);
  assert.equal(result.data.clarification, undefined);
  assert.equal(result.data.people[0].confidence, result.data.candidates[0].confidence);
  assert.ok(result.data.people[0].confidence >= 0.85 && result.data.people[0].confidence <= 1);
  assert.equal(result.cite.length, 1);
  assert.equal(result.cite[0].url, `https://fixture.invalid/subject/person/${encodeURIComponent(name)}`);
};

test('find_people resolves common name typos against the published roster', async () => {
  for (const [query, name] of [
    ['Jacqui Lamby', 'Jacqui Lambie'], ['Tanmy Tyrrell', 'Tammy Tyrrell'],
    ["Llew O'Brine", "Llew O'Brien"], ['Krith Pitt', 'Keith Pitt'],
    ['Malcolm Rboerts', 'Malcolm Roberts'], ['Gaye Tierney', 'Gayle Tierney'],
    ['Anthony Albanes', 'Anthony Albanese'],
  ]) {
    const result = await findPeople(deps, { name: query });
    resolved(result, name);
    assert.ok(result.data.people[0].confidence < 1, query);
  }
});

test('find_people accepts surname-first order, honorifics, punctuation and suffix variants', async () => {
  for (const [query, name] of [
    // The Hansard print 'Katter Bob Jnr' is folded into Bob Katter, the person holding its verified id (fold_ids).
    ['Katter Bob Jnr', 'Bob Katter'], ['Katter, Bob Jr.', 'Bob Katter'],
    ['Bob Katter Junior MP', 'Bob Katter'], ['The Hon. Senator Jacqui Lambie', 'Jacqui Lambie'],
    ['Senator Lambie, Jacqui', 'Jacqui Lambie'], ['Senator Lamby, Jacqui', 'Jacqui Lambie'],
    ['Dr Anthony Albanese MP', 'Anthony Albanese'], ['Van Manen Bert', 'Bert Van Manen'],
    ['Reverend the Hon. Fred Nile MLC', 'Reverend the Hon. Fred Nile'],
    ['Llew O’Brien', "Llew O'Brien"], ['  ANTHONY   ALBANÉSE  ', 'Anthony Albanese'],
  ]) resolved(await findPeople(deps, { name: query }), name);
});

test('nickname resolution uses given names and preserves roster spelling and metadata', async () => {
  for (const [query, name] of [
    ['Robert Katter', 'Bob Katter'], ['William Shorten', 'Bill Shorten'],
    ['Tony Albanese', 'Anthony Albanese'], ['Michael Baird', 'Mike Baird'],
    ['Jacqueline Lambie', 'Jacqui Lambie'], ['Deb O’Neill', "Deborah O'Neill"],
  ]) resolved(await findPeople(deps, { name: query }), name);
  const result = await runTool(deps, 'find_people', { name: 'Robert Katter' });
  const row = roster.people.find(p => p.name === 'Bob Katter');
  assert.deepEqual(result.data.people[0], {
    name: row.name, confidence: 0.995, party: row.party_now, states: row.states,
    chambers: row.chambers, years: [row.first, row.last], current: row.current, speeches_indexed: row.speeches,
    representation: row.representation ?? [], service: [],
  });
});

test('known aliases and surname-only labels do not create false ambiguity', async () => {
  for (const [query, name] of [
    ['Bob Katter', 'Bob Katter'], ['Katter', 'Bob Katter'],
    ["Brendan O'Connor", "Brendan O'Connor"], ['Hugh Mcdermott', 'Hugh McDermott'],
    ['Jacqui Lambie', 'Jacqui Lambie'],
  ]) resolved(await findPeople(deps, { name: query }), name);
  const result = await findPeople(deps, { name: 'Katter' });
  assert.deepEqual(result.data.candidates.map(p => p.name), ['Bob Katter']);
});

test('all invented people in the baseline still return no record, with no suggested stranger', async () => {
  const baseline = JSON.parse(await readFile(new URL('../../scripts/ask_baseline/questions-v1.json', import.meta.url), 'utf8'));
  const fakeNames = baseline.questions.filter(q => q.family === 'negative.fake_person').map(q => q.expected.values.fake);
  assert.equal(fakeNames.length, 15);
  for (const name of fakeNames) {
    const result = await findPeople(deps, { name });
    assert.equal(result.ok, true, name);
    assert.deepEqual(result.data, { people: [], candidates: [], match_status: 'no_match' }, name);
    assert.deepEqual(result.cite, []);
    assert.match(result.notes.join(' '), /OPAX has no record of a parliamentarian named/);
    assert.ok(result.notes.join(' ').includes(name));
    assert.equal(result.data.clarification, undefined);
  }
});

test('matching requires every supplied name part, without substring or nearest-name fallback', async () => {
  for (const name of [
    'Anthony Thistlewood', 'Ingrid Albanese', 'Jacqui Lambieworth', 'Ingrid Stitt-Moore',
    'Ingrid Alexandra Stitt', 'An Wong', 'Albanes', 'Alban', 'Tyrrellson', 'Unlisted Person',
  ]) {
    const result = await findPeople(deps, { name });
    assert.equal(result.data.match_status, 'no_match', name);
    assert.deepEqual(result.data.people, [], name);
    assert.deepEqual(result.data.candidates, [], name);
    assert.equal(result.data.clarification, undefined, name);
  }
  const bothMisspelt = resolvePersonName('Jonn Smitn', [person('John Smith', '1')]);
  assert.equal(bothMisspelt.status, 'no_match');
});

test('exact matches beat fuzzy alternatives regardless of speech count', async () => {
  const people = [person('John Smith', '1', 1), person('Joan Smith', '2', 10000)];
  const result = await findPeople(depsFor(people), { name: 'John Smith' });
  resolved(result, 'John Smith');
  assert.deepEqual(result.data.candidates.map(p => p.confidence), [1, 0.95]);
});

test('equal real matches ask for clarification without resolving the first candidate', async () => {
  const people = [person('John Smith', '1', 1), person('Joan Smith', '2', 10000)];
  for (const ordered of [people, people.toReversed()]) {
    const result = await findPeople(depsFor(ordered), { name: 'Jonn Smith', limit: 1 });
    assert.equal(result.data.match_status, 'ambiguous');
    assert.deepEqual(result.data.people, []);
    assert.equal(result.data.candidates.length, 2);
    assert.equal(result.data.candidates[0].confidence, result.data.candidates[1].confidence);
    assert.match(result.data.clarification, /John Smith/);
    assert.match(result.data.clarification, /Joan Smith/);
    assert.deepEqual(result.cite, []);
  }
  const nicknameTie = await findPeople(deps, { name: 'Rob Brown' });
  assert.equal(nicknameTie.data.match_status, 'ambiguous');
  assert.deepEqual(nicknameTie.data.candidates.map(p => p.name).sort(), ['Bob Brown', 'Robert Brown']);
});

test('one-word lookups retain genuine ambiguity, even beside surname-first aliases', async () => {
  const result = await findPeople(deps, { name: 'Bob' });
  assert.equal(result.data.match_status, 'ambiguous');
  assert.deepEqual(result.data.people, []);
  assert.ok(result.data.candidates.length > 1);
  assert.ok(result.data.candidates.every(p => p.confidence === result.data.candidates[0].confidence));
  resolved(await findPeople(deps, { name: 'Albanese' }), 'Anthony Albanese');
});

test('Jnr and Snr distinguish different people and do not break ties when omitted', async () => {
  const people = [person('John Smith Jnr', '1'), person('John Smith Snr', '2', 10000)];
  resolved(await findPeople(depsFor(people), { name: 'Smith John Junior' }), 'John Smith Jnr');
  resolved(await findPeople(depsFor(people), { name: 'John Smith Sr.' }), 'John Smith Snr');
  assert.equal((await findPeople(depsFor(people), { name: 'John Smith' })).data.match_status, 'ambiguous');
  // The published Bob Katter aliases explicitly identify junior, even though
  // the most common indexed spelling omits the suffix.
  assert.equal((await findPeople(deps, { name: 'Bob Katter Snr' })).data.match_status, 'no_match');
});

test('middle names can be omitted, but supplied middle names must match', async () => {
  const people = [person('Brendan Patrick John O’Connor', '1')];
  for (const name of ["Brendan O'Connor", "Brendan John O'Connor", "O'Connor Brendan Patrick John"])
    resolved(await findPeople(depsFor(people), { name }), 'Brendan Patrick John O’Connor');
  assert.equal((await findPeople(depsFor(people), { name: "Brendan James O'Connor" })).data.match_status, 'no_match');
});

test('different roster IDs remain distinct even when their names are identical', async () => {
  const result = await findPeople(depsFor([person('John Smith', '1'), person('John Smith', '2')]), { name: 'John Smith' });
  assert.equal(result.data.match_status, 'ambiguous');
  assert.deepEqual(result.data.people, []);
  assert.equal(result.data.candidates.length, 2);
});

test('missing roster data is a tool failure, not evidence that a person does not exist', async () => {
  const result = await findPeople({ ...deps, asset: async () => null }, { name: 'Jacqui Lambie' });
  assert.equal(result.ok, false);
  assert.match(result.error, /roster is unavailable/);
  assert.deepEqual(result.cite, []);
});

test('name lookups reject empty input and bound candidate output without changing the winner', async () => {
  assert.equal((await findPeople(deps, { name: ' ' })).ok, false);
  resolved(await findPeople(deps, { name: 'Jacqui Lamby', limit: -1 }), 'Jacqui Lambie');
  assert.ok((await findPeople(deps, { name: 'John', limit: 1000 })).data.candidates.length <= 10);
  const long = await findPeople(deps, { name: 'Ingrid '.repeat(1000) });
  assert.equal(long.data.match_status, 'no_match');
});


test('a service-only profile establishes identity without claiming a zero speech count', async () => {
 const result = await findPeople(depsFor([{...person('Bill Example','19999',0),roster_only:true,aliases:['William Example']}]),{name:'William Example'});
 resolved(result,'Bill Example');
 assert.equal(result.data.people[0].speeches_indexed,null);
 assert.match(result.notes.join(' '),/no speech total is published/);
});

// State Hansards rarely print a party, so a state profile records none: the dated roster of the person's own
// seat does (public/roster-party.js), and the lookup gives it with its date. Invented people.
let fixtureRelease = 0;
const seatDeps = (people, { seats = [], lists = [] } = {}, reads = []) => {
  const index = `/electorates/releases/fixture${++fixtureRelease}/index.json`; // each fixture is its own release
  return {
    origin: 'https://fixture.invalid',
    asset: async path => { reads.push(path); return path === '/parliamentarians.json' ? { people }
      : path === '/electorates/manifest.json' ? { index_url: index }
      : path === index ? { electorates: seats }
      : path === '/data/roster-list-parties.json' ? { observations: lists } : null; },
    kb: async () => { throw new Error('Name resolution must use the roster only'); },
  };
};
const stateMember = (over = {}) => ({ name: 'Jane Citizen', speeches: 40, states: ['nsw'], chambers: ['nsw_la'], first: 2019, last: 2026,
  representation: [{ jurisdiction: 'nsw', chamber: 'nsw_la', electorate: 'Example Bay', state: 'NSW' }], ...over });
const exampleBay = (over = {}) => ({ jurisdiction: 'nsw', chamber: 'nsw_la', name: 'Example Bay', representation_status: 'verified',
  representation_as_of: '2026-12-03', url: '/subject/electorate/nsw-example-bay',
  representatives: [{ party: 'Labor', person: { name: 'Jane Citizen', aliases: [] } }], ...over });

test('a state member with no party on the profile gets the dated party of their seat roster', async () => {
  const result = await findPeople(seatDeps([stateMember()], { seats: [exampleBay()] }), { name: 'Jane Citizen' });
  resolved(result, 'Jane Citizen');
  const hit = result.data.people[0];
  assert.deepEqual([hit.party, hit.party_as_of, hit.party_basis], ['Labor', '2026-12-03', 'parliamentary roster on that date']);
  assert.match(result.notes.join(' '), /parliamentary roster on that date records \(2026-12-03\): give it with that date/);
});

test('the seats and lists of a release are read once, however many party-less profiles are looked up', async () => {
  const reads = [];
  const deps = seatDeps([stateMember(), stateMember({ name: 'Joan Citizen' })], { seats: [exampleBay()] }, reads);
  for (const name of ['Jane Citizen', 'Joan Citizen', 'Jane Citizen']) await findPeople(deps, { name });
  assert.equal(reads.filter(p => p.endsWith('/index.json')).length, 1);
  assert.equal(reads.filter(p => p === '/data/roster-list-parties.json').length, 1);
  // A profile with its own party reads neither.
  const own = [];
  await findPeople(seatDeps([stateMember({ party: 'Greens', party_now: 'Greens' })], { seats: [exampleBay()] }, own), { name: 'Jane Citizen' });
  assert.deepEqual(own.filter(p => p.endsWith('/index.json') || p === '/data/roster-list-parties.json'), []);
});

test('the profile’s explicit current party stands, and a seat that is unverified or held by another name gives none', async () => {
  const own = await findPeople(seatDeps([stateMember({ party: 'Greens', party_now: 'Greens' })], { seats: [exampleBay()] }), { name: 'Jane Citizen' });
  assert.equal(own.data.people[0].party, 'Greens');
  assert.equal('party_as_of' in own.data.people[0], false);
  for (const seat of [exampleBay({ representation_status: 'partial' }), exampleBay({ representatives: [{ party: 'Labor', person: { name: 'Jan Citizen', aliases: [] } }] })]) {
    const none = await findPeople(seatDeps([stateMember()], { seats: [seat] }), { name: 'Jane Citizen' });
    assert.equal(none.data.people[0].party, null);
    assert.equal('party_as_of' in none.data.people[0], false);
  }
  // A surname print never takes a roster's party.
  const print = await findPeople(seatDeps([stateMember({ name: 'Citizen' })], { seats: [exampleBay({ representatives: [{ party: 'Labor', person: { name: 'Citizen', aliases: [] } }] })] }), { name: 'Citizen' });
  assert.equal(print.data.people[0]?.party ?? null, null);
});

test('with no seat roster the latest dated official list of the house gives the party', async () => {
  const lists = [{ name: 'Jane Citizen', aliases: [], jurisdiction: 'nsw', chamber: 'nsw_la', electorate: 'Example Bay', party: 'Nationals',
    as_of: '2026-06-02', source_url: 'https://example.test/list.pdf', basis: 'official list' }];
  const result = await findPeople(seatDeps([stateMember()], { lists }), { name: 'Jane Citizen' });
  assert.deepEqual([result.data.people[0].party, result.data.people[0].party_as_of], ['Nationals', '2026-06-02']);
});

test('on the published data NSW members answer with their party as at the Assembly and Council lists', async () => {
  const asset = async path => JSON.parse(await readFile(new URL('../public' + path, import.meta.url), 'utf8'));
  const live = { origin: 'https://fixture.invalid', asset, kb: async () => { throw new Error('roster only'); } };
  for (const [name, party, date] of [['Chris Minns', 'Labor', '2026-12-03'], ['Tanya Davies', 'Liberal', '2026-12-03'],
    ['Tania Mihailuk', 'Independent', '2026-09-25'], ['Jacinta Allan', 'Labor', '2026-09-09'], ['Georgie Crozier', 'Liberal', '2026-12-24'],
    ['Bev McArthur', 'Liberal', '2026-12-24'], ['Melina Bath', 'Nationals', '2026-12-24'], ['Sheena Watt', 'Labor', '2026-12-24']]) {
    const hit = (await findPeople(live, { name })).data.people[0];
    assert.deepEqual([hit.name, hit.party, hit.party_as_of], [name, party, date], name);
  }
  // A federal member's own party is given as it always was.
  const federal = (await findPeople(live, { name: 'Anthony Albanese' })).data.people[0];
  assert.equal(federal.party, 'Labor');
  assert.equal('party_as_of' in federal, false);
});

test('explicit state and federal seat questions never borrow a representative from the other parliament', async () => {
  const assets = { origin: deps.origin, asset: async path => JSON.parse(await readFile(new URL('../public' + path, import.meta.url), 'utf8')) };
  const jurisdictions = async name => (await findPeople(assets, { name })).data.seats.map(s => s.jurisdiction).sort();
  for (const seat of ['Melbourne', 'Richmond']) {
    assert.deepEqual(await jurisdictions('Who is the state member for ' + seat + '?'), ['vic']);
    assert.deepEqual(await jurisdictions('Current FEDERAL MP for ' + seat), ['federal']);
    assert.deepEqual(await jurisdictions('Member for ' + seat), ['federal', 'vic']);
  }
});

test('missing state coverage for Perth is not a federal answer or a missing person', async () => {
  // Pin the gap so that adding WA coverage does not break this regression.
  const perth = seatDeps([], { seats: [
    exampleBay({ name: 'Perth', status: 'current', jurisdiction: 'federal', chamber: 'representatives', url: '/subject/electorate/federal-perth' }),
    exampleBay({ name: 'Perth', status: 'current', jurisdiction: 'wa', chamber: 'wa_la', url: '/subject/electorate/wa-perth',
      representation_status: 'unknown', representation_as_of: null, representatives: [] }),
  ] });
  const known = await findPeople(perth, { name: 'Who is the federal member for Perth?' });
  assert.deepEqual(known.data.seats.map(s => s.jurisdiction), ['federal']);
  const missing = await findPeople(perth, { name: 'Who is the state member for Perth?' });
  assert.equal(missing.data.seats, undefined);
  assert.deepEqual(missing.data.people, []);
  assert.match(missing.notes[0], /cannot confirm.*representative/i);
  assert.doesNotMatch(missing.notes[0], /parliamentarian named/i);
});
