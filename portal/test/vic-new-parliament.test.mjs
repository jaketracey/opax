// The 61st Parliament of Victoria (elected 28 November 2026, member lists of 24 December 2026) on the published
// release: who sits now, who has left, and what each page and Ask says of them (public/vic-term.js vicLeft).
import {after, test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {build} from 'esbuild';
import {vicLeft, vicSeated, vicTermEnd} from '../public/vic-term.js';
import {vicEndedSeat} from '../src/vic-term-role.ts';
import {personRole, personTitle, roleLine} from '../src/seo-titles.ts';
import {loadWorker, offline} from './worker-harness.mjs';
import {outgoingManifest} from './fixtures/outgoing-vic.mjs';
import {personTermLineHTML, formerReferencePeople, findPerson} from '../public/electorates.js';
import {personVoteKeys, namesakeVotesLine} from '../public/vote-tables.js';
import {earlierSeats, profileHouses} from '../public/profile-jurisdictions.js';
import {partyMembers, partyMembersHTML} from '../public/party-page.js';
import {markNamesakes} from '../../scripts/build_party_index.mjs';
import ts from 'typescript';
import {splitSpeakers} from '../public/speech-attribution.js';

const json = path => JSON.parse(readFileSync(new URL('../public/' + path.replace(/^\//, ''), import.meta.url), 'utf8'));
const manifest = json('electorates/manifest.json'), rows = json(manifest.index_url).electorates, reference = json(manifest.people_url).people;
const people = json('parliamentarians.json').people, person = name => people.find(p => p.name === name);
const role = name => personRole(person(name), 2026, vicEndedSeat(person(name), rows, reference));

test('all 96 Victorian seats are held, on the lists of 24 December 2026', () => {
  const vic = rows.filter(e => e.jurisdiction === 'vic');
  assert.deepEqual([vic.length, vic.flatMap(e => e.representatives).length], [96, 128]);
  assert.ok(vic.every(e => e.representation_status === 'verified' && e.representation_as_of === '2026-12-24' && !e.dissolved_for));
  assert.equal(vicSeated(rows), true);
  assert.equal(vicSeated(json(outgoingManifest.index_url).electorates), false);
});

test('a member no seat names is a former member, however recent their last speech; one who moved seats sits in the new one', () => {
  for (const [name, line] of [['Jacinta Allan', 'former Member for Bendigo East (Vic)'], ['Tim Read', 'former Member for Brunswick (Vic)'],
    ['Harriet Shing', 'former MLC for Eastern Victoria (Vic)'], ['Nick McGowan', 'Member for Ringwood (Vic)'],
    ['Ryan Batchelor', 'MLC for North-Eastern Metropolitan (Vic)'], ['John Pesutto', 'Member for Hawthorn (Vic)']]) assert.equal(roleLine(role(name)), line);
  assert.equal(personTitle('Jacinta Allan', role('Jacinta Allan'), 'Speeches'), 'Jacinta Allan, former Member for Bendigo East (Vic) · OPAX');
  // Every full-name Victorian profile: it sits exactly when a seat names it.
  const names = new Set(rows.filter(e => e.jurisdiction === 'vic').flatMap(e => e.representatives.map(r => r.person.name.replace(/[’]/g, "'").toLowerCase())));
  const full = people.filter(p => /\s/.test(p.name) && p.representation?.some(r => r.jurisdiction === 'vic'));
  const sits = full.filter(p => !vicLeft(p, rows));
  assert.deepEqual(sits.filter(p => !names.has(p.name.replace(/[’]/g, "'").toLowerCase())).map(p => p.name), []);
  assert.equal(sits.length, 48);
  assert.ok(full.every(p => vicTermEnd(p, rows) === null), 'the rule for the ended houses no longer applies');
});

test('a surname print is out only when nobody of that surname holds its seat; other parliaments and a partial roster say nothing', () => {
  assert.equal(vicLeft(person('McLeish'), rows), false);
  assert.equal(vicLeft(person('Battin'), rows), true, 'Gembrook, which Brad Battin left for Berwick in 2022');
  const seat = {jurisdiction: 'vic', chamber: 'vic_la', electorate: 'Bendigo East'};
  assert.equal(vicLeft({name: 'Jacinta Allan', representation: [{...seat, jurisdiction: 'nsw', chamber: 'nsw_la'}]}, rows), false);
  assert.equal(vicLeft({name: 'Jacinta Allan', representation: [seat]}, rows.map(e => e.name === 'Ripon' ? {...e, representation_status: 'partial'} : e)), false);
  assert.equal(vicLeft({name: 'Jacinta Allan', representation: [seat]}, null), false);
});

test('Ask: a member who left is no longer serving, and a returned one is current', async () => {
  const out = await build({entryPoints: [new URL('../src/ask-identity.ts', import.meta.url).pathname], bundle: true, platform: 'node', format: 'esm', write: false});
  const {identityAnswer} = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
  const ask = async name => (await identityAnswer({question: `Is ${name} still in parliament?`}, {origin: 'https://example.test', kb: async () => { throw Error('no search'); }, asset: async path => json(path)})).answer;
  for (const name of ['Jacinta Allan', 'Tim Read', 'Harriet Shing']) assert.match(await ask(name), new RegExp(`${name} is recorded as no longer serving in parliament\\.`));
  for (const name of ['John Pesutto', 'Nick McGowan', 'Ryan Batchelor']) assert.match(await ask(name), new RegExp(`${name} is recorded as a current member of parliament`));
});

const restore = offline();
after(restore);
const worker = await loadWorker(new URL('../src/index.ts', import.meta.url).pathname, new URL('../public/', import.meta.url).pathname);
const page = async path => { const r = await worker.fetch(path); assert.equal(r.status, 200, path); return new JSDOM(await r.text()).window.document; };

test('the pages: a new member, a member who left, a member who moved, and the outgoing Speaker', async () => {
  const adams = await page('/subject/person/natalie-adams');
  assert.match(adams.querySelector('meta[name="description"]').content, /^Natalie Adams\. One Nation\. North-Eastern Metropolitan, Legislative Council \(Victoria\)\./);
  const allan = await page('/subject/person/jacinta-allan');
  assert.match(allan.title, /^Jacinta Allan, former Member for Bendigo East/);
  assert.doesNotMatch(allan.title + allan.querySelector('meta[name="description"]').content, /Allan MP|until the Assembly/);
  assert.match((await page('/subject/person/nick-mcgowan')).title, /^Nick McGowan MP, Member for Ringwood/);
  const speaker = await page('/subject/person/maree-edwards');
  assert.match(speaker.title, /^Maree Edwards, former Member for Bendigo West/);
  assert.match(speaker.querySelector('meta[name="description"]').content, /^Maree Edwards\. .*Formerly Bendigo West, Legislative Assembly \(Victoria\)\./);
});

test('the page head: a member who left is "former Member for", and one who moved is not shown in two seats', async () => {
  const head = async slug => (await page(`/subject/person/${slug}`)).querySelector('.subject-tag').textContent;
  for (const [slug, name, line] of [['jacinta-allan', 'Jacinta Allan', 'former Member for Bendigo East'], ['harriet-shing', 'Harriet Shing', 'former MLC for Eastern Victoria']]) {
    assert.ok((await head(slug)).includes(line), slug);
    assert.equal(new JSDOM(`<p>${personTermLineHTML(person(name), rows)}</p>`).window.document.body.textContent, line);
  }
  assert.ok((await head('maree-edwards')).includes('former Member for Bendigo West'));
  const [edwards] = formerReferencePeople(people, reference).filter(p => p.person.name === 'Maree Edwards');
  assert.match(personTermLineHTML({name: 'Maree Edwards', current: false, representation: edwards.seats.map(e => ({electorate: e.name, jurisdiction: e.jurisdiction, chamber: e.chamber}))}, rows),
    /^former Member for <a href="\/subject\/electorate\/[^"]+">Bendigo West<\/a>$/);
  for (const name of ['Nick McGowan', 'Ryan Batchelor', 'John Pesutto']) assert.equal(personTermLineHTML(person(name), rows), '', name);

  // Two people with a federal seat behind them: one left the new parliament, one sits in it.
  const cheeseman = await page('/subject/person/darren-cheeseman');
  assert.equal(cheeseman.title, 'Darren Cheeseman, former Member for South Barwon (Vic) · OPAX');
  assert.match(cheeseman.querySelector('.subject-tag').textContent, /former Member for South Barwon/);
  assert.match(cheeseman.querySelector('meta[name="description"]').content, /Independent \(parliamentary roster as at 9 Sep 2026\).*Formerly Corangamite/);
  const crewther = await page('/subject/person/chris-crewther');
  assert.match(crewther.title, /^Chris Crewther MP, (?:Liberal )?Member for Mornington/);
  assert.match(crewther.querySelector('.subject-tag').textContent, /Mornington.*formerly House of Representatives/s);
  assert.doesNotMatch(crewther.querySelector('.subject-tag').textContent, /Dunkley/);
  // A name is found however its apostrophe is typed.
  assert.equal(findPerson(reference, 'Danny O’Brien')?.name, "Danny O'Brien");
  assert.equal(findPerson(reference, "Michael O'Brien")?.electorates.length > 0, true);

  assert.deepEqual(earlierSeats(person('Ryan Batchelor')), ['Southern Metropolitan']);
  assert.deepEqual(earlierSeats(person('Nick McGowan')), [], 'the Council itself is what he left');
  assert.deepEqual(profileHouses(person('Nick McGowan')).rows.map(r => [r.chamber, r.status]).sort(), [['vic_la', ''], ['vic_lc', 'former']]);
  // The iPhone app reads the last recorded seat as the one they hold.
  for (const [name, seat] of [['Nick McGowan', 'Ringwood'], ['Ryan Batchelor', 'North-Eastern Metropolitan']]) {
    assert.deepEqual(person(name).representation.map(r => r.end || null), ['2026-11-03', null]);
    assert.equal(person(name).representation.at(-1).electorate, seat);
  }
  assert.match((await page('/subject/person/ryan-batchelor')).querySelector('meta[name="description"]').content, /\. North-Eastern Metropolitan, Legislative Council \(Victoria\); formerly Southern Metropolitan/);
  const batchelor = await head('ryan-batchelor'), mcgowan = await head('nick-mcgowan');
  assert.match(batchelor, /North-Eastern Metropolitan.*formerly Southern Metropolitan/s);
  assert.match(mcgowan, /Ringwood.*formerly Legislative Council/s);
  assert.doesNotMatch(mcgowan.replace(/formerly.*/s, ''), /North-Eastern Metropolitan/);
});

test('Steve Martin, Member for Benambra, is not the senator of 2018 and 2019: votes, party lists, pay and expenses', async () => {
  const votes = json('votes.json');
  assert.deepEqual(personVoteKeys('Steve Martin', undefined, votes).sort(), ['10905', 'vic:steve-martin']);
  assert.deepEqual(personVoteKeys('Steve Martin', undefined, votes, ['vic']), ['vic:steve-martin']);
  assert.match(namesakeVotesLine('Steve Martin', votes, ['vic']), /^Another Steve Martin voted in the federal parliament\./);
  assert.equal(namesakeVotesLine('Natalie Adams', votes, ['vic']), '');
  assert.equal(personVoteKeys('Danny O’Brien', undefined, votes).length, 1);
  assert.equal(namesakeVotesLine('Steve Martin', votes), '');

  const doc = await page('/subject/person/steve-martin'), text = doc.querySelector('main').textContent;
  assert.match(doc.title, /Steve Martin/);
  assert.ok(text.includes('Another Steve Martin voted in the federal parliament.'));
  assert.doesNotMatch(text, /286|Senate/);

  const divisions = json('graph/party-members.json'), h = {esc: s => String(s ?? ''), photoUrlFor: () => 'photo.jpg', personUrl: n => '/subject/person/' + n.toLowerCase().replaceAll(' ', '-'),
    stateName: s => s, partyChipHTML: p => p, same: (a, b) => a === b, yearSpan: (a, b) => `${a}-${b}`, sourceLineHTML: () => ''};
  const list = label => partyMembers(label, {roster: people, divisions}), all = m => [...m.current, ...m.former].filter(x => x.name === 'Steve Martin');
  assert.deepEqual(all(list('Liberal')).map(m => [m.divisions, m.last]), [[0, all(list('Liberal'))[0].last]]);
  for (const label of ['Nationals', 'Independent']) {
    const members = list(label), [senator] = all(members);
    assert.equal(all(members).length, 1, label); assert.equal(senator.namesake, true); assert.equal(members.current.includes(senator), false);
    assert.doesNotMatch(partyMembersHTML(label, {current: [], former: [senator]}, h), /href="\/subject\/person\/steve-martin"|photo\.jpg/);
  }
  // Only a seat-only member's own address is kept apart, and only from a parliament they have not sat in.
  const own = {slug: 'steve-martin'}, state = {slug: 'steve-martin'}, other = {slug: 'penny-wong'};
  markNamesakes([own, state, other], row => new Set([row === state ? 'vic' : 'federal']), {Liberal: [{name: 'Steve Martin', jurisdiction: 'vic', reference: true}, {name: 'Penny Wong', jurisdiction: 'vic'}]});
  assert.deepEqual([own.namesake, state.namesake, other.namesake], [true, undefined, undefined]);
});

test('a new member is found by their own name, not a similar one', async () => {
  const load = async entry => { const out = await build({entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, platform: 'node', format: 'esm', write: false});
    return import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64')); };
  const [{findPeople}, {cataloguePerson}] = await Promise.all([load('../src/agentic-tools.ts'), load('../src/tools/reference-people.ts')]);
  const deps = {origin: 'https://example.test', kb: async () => { throw Error('no search'); }, asset: async path => json(path)};
  for (const name of ['Steve Martin', 'Graham Watt', 'Natalie Adams']) {
    const {data} = await findPeople(deps, {name});
    assert.deepEqual([data.match_status, data.people.map(p => p.name)], ['matched', [name]]);
    assert.ok(!(data.people[0].service || []).some(s => s.jurisdiction === 'federal'), name);
    assert.equal(await cataloguePerson(deps, name, 'Tim Watts'), name);
  }
  assert.equal((await findPeople(deps, {name: 'Penny Wong'})).data.people[0].name, 'Penny Wong');
  assert.equal(await cataloguePerson(deps, 'penny wong', 'Penny Wong'), 'Penny Wong');
  assert.equal(await cataloguePerson(deps, 'Nobody Ofthatname', null), null);
});

test('Ask names who holds a seat now, not whoever an older speech calls its member', async () => {
  const load = async entry => { const out = await build({entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, platform: 'node', format: 'esm', write: false});
    return import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64')); };
  const [{findPeople}, {factSheet}] = await Promise.all([load('../src/agentic-tools.ts'), load('../src/agentic-ask.ts')]);
  const deps = {origin: 'https://example.test', kb: async () => { throw Error('no search'); }, asset: async path => json(path)};
  const holder = rows.find(e => e.jurisdiction === 'vic' && e.name === 'Bendigo West').representatives[0];
  assert.notEqual(holder.person.name, 'Maree Edwards');
  for (const name of ['Bendigo West', 'bendigo west', 'Member for Bendigo West', 'the member for Bendigo West?', 'electorate of Bendigo West']) {
    const result = await findPeople(deps, {name});
    assert.deepEqual(result.data.seats.map(s => s.members), [[{name: holder.person.name, party: holder.party}]], name);
    assert.deepEqual(result.data.people, []);
    const fact = factSheet([result]).facts.find(f => f.cite.url.includes('/subject/electorate/'));
    assert.equal(fact.text, `The member for Bendigo West in the Legislative Assembly (Victoria) is ${holder.person.name} (${holder.party}), on the parliamentary roster of 24 December 2026`);
    assert.equal(fact.cite.kind, 'record');
    assert.match(result.notes[0], /is an electorate: use these current members/);
  }
  const region = (await findPeople(deps, {name: 'North-Eastern Metropolitan'})).data.seats;
  assert.equal(region.length, 1); assert.equal(region[0].members.length, 5); assert.ok(region[0].members.some(m => m.name === 'Natalie Adams'));
  // A one-word seat, and a seat name two parliaments share, each with its own house.
  assert.equal((await findPeople(deps, {name: 'Grayndler'})).data.seats[0].members[0].name, 'Anthony Albanese');
  const shared = rows.filter(e => e.status === 'current' && e.name === 'Melbourne').map(e => e.chamber).sort();
  assert.ok(shared.length > 1);
  assert.deepEqual((await findPeople(deps, {name: 'Member for Melbourne'})).data.seats.map(s => s.chamber).sort(), shared);
  // A surname that is also a seat still asks which person; the seat is offered second.
  const cook = await findPeople(deps, {name: 'Cook'});
  assert.ok(cook.data.seats.length); assert.equal(cook.data.match_status, 'ambiguous');
  assert.match(cook.notes[0], /Ask the clarification question/); assert.match(cook.notes.at(-1), /only if the question is about the electorate of Cook/);
  // A person stays a person, and a name on no list stays unknown.
  for (const name of ['Penny Wong', 'Natalie Adams', 'Nobody Ofthatname']) assert.equal((await findPeople(deps, {name})).data.seats, undefined, name);
  // A Victorian seat whose parliament has ended names nobody as current.
  const old = {...deps, asset: async path => path === '/electorates/manifest.json' ? outgoingManifest : json(path)};
  assert.equal((await findPeople(old, {name: 'Bendigo West'})).data.seats, undefined);
});

test('the browser holds the same members as the server, the outgoing Speaker included', async () => {
  const app = ts.createSourceFile('app.js', readFileSync(new URL('../public/app.js', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true);
  const loader = app.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'loadParliamentarians').getText(app);
  const run = Function('fetch', 'loadElectorateModule', 'personUrlsReady', 'personUrls', 'splitSpeakers', `let parliamentariansPromise = null; ${loader}; return loadParliamentarians();`);
  const {personNameKey} = await import('../public/canonical-urls.js');
  const module = {loadPeople: async () => ({people: reference}), formerReferencePeople};
  const held = (await run(async () => Response.json({people: structuredClone(people)}), async () => module, Promise.resolve(), {personNameKey}, splitSpeakers)).people;
  const of = name => held.filter(p => p.name === name);
  assert.deepEqual(of('Maree Edwards').map(p => [p.current, p.seat_only, p.states]), [[false, true, ['vic']]]);
  assert.deepEqual(of('Steve Martin').map(p => [p.current, p.seat_only, p.party_now]), [[true, true, 'Liberal']]);
  assert.equal(new Set(held.map(p => p.name)).size, held.length);
});
