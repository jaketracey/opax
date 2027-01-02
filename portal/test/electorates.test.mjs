import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { representationAt, validDate, profileHTML, directorySpec, findPerson, outlineHTML, displayName } from '../public/electorates.js';

const detail = { capacity: 5, terms: [
  { person_id: 'a', start: '2020-01-01', end: '2024-01-01', start_precision: 'day', end_precision: 'day', party_periods: [{ party: 'Labor', start: '2020-01-01', end: '2022-01-01' }, { party: 'Independent', start: '2022-01-01', end: '2024-01-01' }] },
  { person_id: 'b', start: '2024-01-01', end: null, start_precision: 'day', end_precision: 'open', observed_through: '2026-09-01', party_periods: [] },
], rosters: [{ as_of: '2026-09-04', complete: true, members: [{ person_id: 'a' }, { person_id: 'b' }] }] };
test('dates and representation respect exact evidence boundaries', () => {
  assert.equal(validDate('2023-02-29'), false);
  assert.equal(validDate('2024-02-29'), true);
  assert.equal(representationAt(detail, '2022-01-01').members[0].party, 'Independent');
  assert.deepEqual(representationAt(detail, '2024-01-01').members.map((m) => m.person_id), ['b']);
  assert.equal(representationAt(detail, '2026-09-02').status, 'unknown');
  assert.equal(representationAt(detail, '2026-09-04').members.length, 2);
  assert.equal(representationAt(detail, '2026-09-05').status, 'unknown');
});
test('ambiguous person names never auto-join', () => {
  const people = [{ name: 'A Person', aliases: ['Alias'] }, { name: 'Other Person', aliases: ['Alias'] }];
  assert.equal(findPerson(people, 'Alias'), null);
  assert.equal(findPerson(people, 'a person'), people[0]);
});
const manifest = JSON.parse(readFileSync(new URL('../public/electorates/manifest.json', import.meta.url)));
const publicFile = (path) => new URL(`../public${path}`, import.meta.url);
const index = JSON.parse(readFileSync(publicFile(manifest.index_url)));
test('the results filter and links include every NSW district with a published 2023 count', async t => {
  const results = JSON.parse(readFileSync(new URL('../src/nsw-2023.json', import.meta.url)));
  t.mock.method(globalThis, 'fetch', async path => Response.json(JSON.parse(readFileSync(publicFile(path)))));
  const spec = await directorySpec();
  const hasResults = spec.filters.find(f => f.key === 'results').test;
  const byElections = spec.sorts.find(([key]) => key === 'elections')[2];
  const nsw = spec.items.filter(e => e.jurisdiction === 'nsw');
  const districts = nsw.filter(hasResults).sort(byElections);
  assert.equal(districts.length, 93);
  assert.deepEqual(districts.map(e => e.name).sort(), Object.values(results).map(r => r.name).sort());
  for (const seat of districts) {
    const slug = seat.slug.replace(/^nsw-nsw-la-nsw-/, '');
    assert.equal(results[slug].name, seat.name);
    const row = spec.row(seat);
    assert.ok(row.includes(`href="/nsw-election-2027/${slug}"`));
    assert.match(row, /2023 election result/);
    assert.doesNotMatch(row, /No election results/);
    assert.deepEqual(seat.representatives, index.electorates.find(e => e.slug === seat.slug).representatives);
  }
  const council = nsw.find(e => e.chamber === 'nsw_lc');
  assert.equal(hasResults(council), false);
  assert.doesNotMatch(spec.row(council), /nsw-election-2027/);
  assert.ok(byElections(districts.at(-1), council) < 0);
  const penrith = JSON.parse(readFileSync(publicFile(districts.find(e => e.name === 'Penrith').detail_url)));
  assert.match(profileHTML(penrith), /href="\/nsw-election-2027\/penrith"/);
  assert.doesNotMatch(profileHTML(penrith, '2023-03-25'), /nsw-election-2027/);
});
test('Victorian rows open the declared result for that exact district or region', async t => {
  const results = JSON.parse(readFileSync(publicFile('/vic-declarations-2026.json')));
  t.mock.method(globalThis, 'fetch', async path => Response.json(JSON.parse(readFileSync(publicFile(path)))));
  const spec = await directorySpec();
  const hasResults = spec.filters.find(f => f.key === 'results').test;
  const seats = spec.items.filter(e => e.jurisdiction === 'vic' && hasResults(e));
  assert.equal(seats.length, 96);
  assert.equal(seats.filter(e => e.chamber === 'vic_lc').length, 8);
  assert.doesNotMatch(spec.lede({ jur: 'vic' }), /unavailable|Try again/);
  for (const seat of seats) {
    const row = spec.row(seat);
    const result = results.seats[seat.name];
    assert.equal(result.chamber, seat.chamber);
    assert.ok(row.includes(`href="${result.url}"`));
    assert.match(row, /2026 election result/);
    assert.ok(row.includes(`href="${seat.url}"`));
    assert.deepEqual(seat.representatives, index.electorates.find(e => e.slug === seat.slug).representatives);
  }
});
test('failed or incomplete Victorian results leave rosters searchable and offer a scoped retry', async t => {
  const path = '/vic-declarations-2026.json';
  const results = JSON.parse(readFileSync(publicFile(path)));
  const name = 'Southern Metropolitan';
  results.seats[name].members.pop();
  let unavailable = true;
  t.mock.method(globalThis, 'fetch', async url => {
    if (url !== path) return Response.json(JSON.parse(readFileSync(publicFile(url))));
    return unavailable ? new Response('', { status: 503 }) : Response.json(results);
  });
  for (const expected of [0, 95]) {
    const spec = await directorySpec();
    const hasResults = spec.filters.find(f => f.key === 'results').test;
    const vic = spec.items.filter(e => e.jurisdiction === 'vic');
    assert.equal(vic.filter(hasResults).length, expected);
    assert.equal(spec.items.filter(e => e.jurisdiction === 'nsw' && hasResults(e)).length, 93);
    const region = vic.find(e => e.name === name);
    const row = spec.row(region);
    assert.match(row, /unavailable/);
    assert.doesNotMatch(row, /No election results|Elected 28 November|Region-results/);
    assert.ok(spec.text(region).includes(region.representatives[0].person.name));
    const detail = JSON.parse(readFileSync(publicFile(region.detail_url)));
    assert.match(profileHTML(detail), /2026 election result is unavailable here/);
    assert.doesNotMatch(profileHTML(detail, '2026-11-27'), /2026 election result|Try again/);
    assert.doesNotMatch(profileHTML({ ...detail, representation_as_of: '2026-11-03' }), /Try again/);
    for (const filter of [{}, { jur: 'vic', results: '1' }, { chamber: 'vic_lc' }]) {
      const notice = spec.lede(filter);
      assert.ok(notice.includes(`href="${results.index}"`));
      assert.match(notice, /Try again/);
    }
    for (const filter of [{ jur: 'nsw' }, { state: 'nsw' }, { chamber: 'senate' }, { status: 'historical' }])
      assert.doesNotMatch(spec.lede(filter), /Try again/);
    if (expected) assert.doesNotMatch(spec.lede({ chamber: 'vic_la' }), /Try again/);
    unavailable = false;
  }
});
test('profile facts keep current and historical seats linked without duplicating recorded affiliations', async () => {
  const { personRepresentationRows, personElectorateLinksHTML } = await import('../public/electorates.js');
  const people = JSON.parse(readFileSync(publicFile(manifest.people_url))).people;
  const pocock = findPerson(people, 'David Pocock');
  const recorded = [{ jurisdiction: 'federal', chamber: 'senate', electorate: 'ACT', state: 'ACT' }];
  const rows = personRepresentationRows(pocock, recorded, index.electorates);
  assert.equal(rows.length, 1);
  assert.equal(rows[0][0], 'Electorate');
  assert.ok(rows[0][1].includes(pocock.electorates[0].url));
  assert.match(rows[0][1], /Verified/);
  assert.ok(personElectorateLinksHTML(pocock).includes(pocock.electorates[0].url));
  const morrison = findPerson(people, 'Scott Morrison');
  assert.match(personElectorateLinksHTML(morrison), />Cook<\/a>/);
  assert.equal(personRepresentationRows(morrison)[0][0], 'Representation history');
  const henderson = findPerson(people, 'Sarah Henderson');
  assert.match(personElectorateLinksHTML(henderson), />Victoria<\/a>/);
  assert.doesNotMatch(personElectorateLinksHTML(henderson), /Corangamite/);
  assert.equal(personRepresentationRows(henderson).length, 2);
  assert.match(personRepresentationRows(null, recorded, index.electorates)[0][1], /<a href=/);
  const unsafe = [{ ...recorded[0], electorate: '<img src=x>' }];
  assert.ok(!personElectorateLinksHTML(null, unsafe, index.electorates).includes('<img'));
  assert.deepEqual(personRepresentationRows(null), []);
});
test('released electorates render complete candidate lists, safe HTML and distinct count labels', () => {
  for (const name of ['Farrer', 'Corangamite', 'Southern Metropolitan', 'Bass']) {
    const entry = index.electorates.find((e) => e.name === name);
    const data = JSON.parse(readFileSync(publicFile(entry.detail_url)));
    const html = profileHTML(data);
    assert.match(html, /<h2 class="ui-section-title">(Current|Last recorded) members?<\/h2>/);
    assert.doesNotMatch(html, /verified representation|Retrieved|\(exclusive\)|end not recorded/);
    for (const contest of data.elections) for (const c of contest.candidates) assert.ok(html.includes(c.name.replaceAll('&', '&amp;').replaceAll("'", '&#39;')));
    if (data.elections.length) assert.match(html, /Two-candidate preferred/);
    const unsafe = profileHTML({ ...data, name: '<img src=x onerror=alert(1)>' });
    assert.ok(!unsafe.includes('<img src=x'));
    assert.ok(unsafe.includes('&lt;img'));
    const boundary = data.boundaries.find((b) => b.geometry);
    if (boundary) assert.match(outlineHTML(boundary, data.name), /<svg/);
  }
});
test('same names remain separate by jurisdiction and multi-member seats retain all representatives', () => {
  const bass = index.electorates.filter((e) => e.name === 'Bass');
  assert.ok(bass.length >= 3);
  assert.equal(new Set(bass.map((e) => e.electorate_id)).size, bass.length);
  const south = index.electorates.find((e) => e.name === 'Southern Metropolitan');
  assert.equal(south.representatives.length, 5);
  assert.equal(index.electorates.filter((e) => e.name === 'Corangamite').length, 1);
});

test('unknown representation is distinct from a verified vacancy, including future dates', () => {
  const d = { ...detail, rosters: [{ as_of: '2026-09-04', complete: true, members: [] }] };
  const vacancy = representationAt(d, '2026-09-04');
  assert.equal(vacancy.status, 'verified');
  assert.deepEqual(vacancy.members, []);
  assert.equal(representationAt(d, '2026-09-05').status, 'unknown');
});

test('shared navigation retains electorate, person, supplier and agency entry points', async () => {
  await import('../public/navigation.js');
  const navigation = globalThis.OpaxNavigation;
  const links = navigation.sections.flatMap((section) => section.children || []).map(([href]) => href);
  for (const href of ['/subject/electorate', '/subject/person', '/subject/supplier', '/subject/agency']) assert.ok(links.includes(href));
  assert.equal(navigation.active('/subject/electorate'), 'people');
});

test('recorded affiliations link only to unique electorate pages in their stated chamber and jurisdiction', async () => {
  const { recordedElectorate, recordedRepresentationHTML } = await import('../public/electorates.js');
  const seats = index.electorates;
  for (const jurisdiction of ['federal', 'vic', 'tas']) {
    const chamber = { federal: 'representatives', vic: 'vic_la', tas: 'tas_ha' }[jurisdiction];
    const representation = { jurisdiction, chamber, electorate: 'Bass', state: jurisdiction === 'vic' ? 'VIC' : 'TAS' };
    const seat = recordedElectorate(representation, seats);
    assert.equal(seat.jurisdiction, jurisdiction);
    assert.equal(seat.chamber, chamber);
    assert.ok(recordedRepresentationHTML(representation, seats).includes(`href="${seat.url}"`));
  }
  const senate = { jurisdiction: 'federal', chamber: 'senate', electorate: 'ACT', state: 'ACT' };
  assert.equal(recordedElectorate(senate, seats).name, 'Australian Capital Territory');
  const council = { jurisdiction: 'nsw', chamber: 'nsw_lc', electorate: 'Legislative Council district of New South Wales', state: 'NSW' };
  assert.equal(recordedElectorate(council, seats).name, 'New South Wales');
  assert.equal(recordedElectorate({ ...council, electorate: 'Werriwa' }, seats), null, 'a former House seat is not silently attributed to the Council');
  assert.equal(recordedElectorate(senate, [...seats, recordedElectorate(senate, seats)]), null, 'ambiguous matches stay unlinked');
  assert.ok(!recordedRepresentationHTML({ ...senate, electorate: '<script>unknown</script>' }, seats).includes('<script>'));
  assert.ok(!recordedRepresentationHTML(senate, []).includes('<a'), 'missing reference data retains the source label');
});

test('roster names in capitals read in title case; Mc, Mac and O\' keep their shape', () => {
  assert.equal(displayName('JANE McEXAMPLE'), 'Jane McExample');
  assert.equal(displayName('ALEX MacSAMPLE'), 'Alex MacSample');
  assert.equal(displayName("SAM O'TEST"), "Sam O'Test");
  assert.equal(displayName('Robin McTest'), 'Robin McTest');
});
test('an electorate page has one visible title and names its related electorates plainly', () => {
  const entry = index.electorates.find((e) => e.name === 'Farrer');
  const data = JSON.parse(readFileSync(publicFile(entry.detail_url)));
  const html = profileHTML({ ...data, relations: [{ related: { slug: 'x', name: 'Elsewhere', chamber: 'senate' }, vintage: '2026 source configuration' }, { related: { slug: 'y', name: 'Other', chamber: 'senate' }, vintage: '2025' }] });
  assert.match(html, /^<div class="ui-page-head el-head"><h1 id="subject-title" tabindex="-1">Farrer<\/h1>/);
  assert.doesNotMatch(html, /source configuration/);
  assert.match(html, />Elsewhere<\/a> · Senate<\/li>/);
  assert.match(html, />Other<\/a> · Senate<\/li>/);
  assert.doesNotMatch(html, / as at 20\d\d/);
  assert.match(html, /<h2 class="ui-section-title">Related electorates<\/h2>/);
  const upper = profileHTML({ ...data, relations: [{ kind: 'within_upper_house', related: { slug: 'x', name: 'New South Wales', chamber: 'senate' }, vintage: '2026' }] });
  assert.match(upper, /<h2 class="ui-section-title">Also represents you<\/h2>/);
  assert.match(upper, /<h2 class="ui-section-title">Who lives here<\/h2>/);
});
test('service periods read as dates: "Since" for an open record, "to" for a closed one', () => {
  const entry = index.electorates.find((e) => e.name === 'Farrer');
  const data = JSON.parse(readFileSync(publicFile(entry.detail_url)));
  const html = profileHTML({ ...data, terms: [
    { person_id: 'x', start: '1996-03-02', end: null, end_precision: 'open', observed_through: '2026-09-09', party_periods: [] },
    { person_id: 'y', start: '1990-03-24', end: '1996-03-02', end_precision: 'day', party_periods: [] },
  ] });
  assert.match(html, /Since <time>2 Mar 1996<\/time>/);
  assert.match(html, /<time>24 Mar 1990<\/time> to <time>2 Mar 1996<\/time>/);
  assert.doesNotMatch(html, /\(exclusive\)|end not recorded|observed /);
  assert.match(html, /As at /);
});

test('no Victorian electorate profile draws an electoral authorisation: the election is over', () => {
  const seats = index.electorates.filter(e => e.jurisdiction === 'vic');
  assert.ok(seats.length >= 96);
  for (const seat of seats) assert.doesNotMatch(profileHTML(JSON.parse(readFileSync(publicFile(seat.detail_url)))), /Authorised by|class="authorisation|corrections@opax\.com\.au/, seat.url);
});
test('Census citations distinguish personal and household income and show labour force participation', () => {
  const entry = index.electorates.find((e) => e.name === 'Brisbane' && e.jurisdiction === 'federal');
  const data = JSON.parse(readFileSync(publicFile(entry.detail_url)));
  const [profile] = data.demographics;
  const html = profileHTML(data);
  assert.match(html, /Median personal income<\/dt><dd>\$1,140\/week/);
  assert.match(html, /Median household income<\/dt><dd>\$2,114\/week/);
  assert.match(html, /Labour force participation<\/dt><dd>73\.2%/);
  assert.match(html, /2021 Census geography/);
  assert.match(html, /aged 15 and over/);
  assert.match(html, /stated a birthplace/);

  const partial = { ...profile, indicators: { median_income: null, labour_force_participation: 0 } };
  const sparse = profileHTML({ ...data, demographics: [partial] });
  assert.doesNotMatch(sparse, /Median personal income|Median household income|stated a birthplace|aged 15 and over/);
  assert.match(sparse, /Labour force participation<\/dt><dd>0%/);
});
test('empty census and election sections are left out, heading and all', () => {
  const entry = index.electorates.find((e) => e.name === 'Farrer');
  const data = JSON.parse(readFileSync(publicFile(entry.detail_url)));
  assert.ok(data.demographics.length && data.elections.length, 'fixture seat has both sections');
  const full = profileHTML(data);
  assert.match(full, /id="el-context"/);
  assert.match(full, /id="el-elections"/);
  const empty = profileHTML({ ...data, demographics: [], elections: [] });
  for (const gone of ['id="el-context"', 'Who lives here', 'id="el-elections"', 'Election timeline']) assert.ok(!empty.includes(gone), gone);
  assert.doesNotMatch(empty, /imported|indexed|in this release|dated release/i);
  assert.match(empty, /id="el-history"/);
});

test('show the winning vote difference only for a complete final two-candidate count', () => {
  const seat = name => JSON.parse(readFileSync(publicFile(index.electorates.find(r=>r.name===name && r.election_count).detail_url)));
  const bradfield = seat('Bradfield');
  const record = bradfield.elections.find(e=>e.election.poll_date==='2025-05-03');
  const render = contest => profileHTML({...bradfield,elections:[contest]});
  assert.match(render(record), /Nicolette Boele won by 26 votes after preferences/);
  assert.match(render(record), /Gisele Kapterian led on first preferences/);
  assert.doesNotMatch(render({...record,status:'provisional'}), /won by/);
  const partial=structuredClone(record);
  partial.candidates.find(c=>c.elected).votes.find(v=>v.kind==='tcp').denominator++;
  assert.doesNotMatch(render(partial), /won by/);
  const moore=profileHTML(seat('Moore'));
  assert.match(moore, /No party listed/);
  assert.doesNotMatch(moore, /<small>Unknown<\/small>/);
});

const houseSeat = name => JSON.parse(readFileSync(publicFile(index.electorates.find(
  e => e.chamber === 'representatives' && e.name === name
).detail_url)));

test('historical profiles show the last recorded service with dates, never a current member or a guess', () => {
  const seat = houseSeat('Higgins');
  const held = (detail, on) => profileHTML(detail, on).split('id="el-held"')[1].split('</section>')[0];
  const summary = held(seat);
  assert.match(summary, /Last recorded member/);
  assert.match(summary, /href="\/subject\/person\/michelle-ananda-rajah"/);
  assert.match(summary, /21 May 2022<\/time> to <time>3 May 2025/);
  assert.doesNotMatch(summary, /Current member|No confirmed representative/);
  assert.match(held(seat, '2025-05-03'), /No confirmed representative/);
  assert.doesNotMatch(held(seat, '2021-01-01'), /Michelle Ananda-Rajah/);
  const last = seat.terms.find(t => t.end === '2025-05-03');
  for (const terms of [[], [last, { ...last, person_id: 'other' }], [{ ...last, end: null }],
    [{ ...last, start_precision: 'year' }], [{ ...last, person_id: 'missing' }], [{ ...last, sources: [] }]]) {
    assert.doesNotMatch(held({ ...seat, terms }), /ui-byline-name/);
  }
  assert.doesNotMatch(held({ ...seat, status: 'current' }), /ui-byline-name/);
  assert.doesNotMatch(held({ ...seat, capacity: 2 }), /ui-byline-name/);
  const sourceOnly = held({ ...seat, people: { [last.person_id]: { name: 'Unknown Profile Fixture' } } });
  assert.match(sourceOnly, /<span class="ui-byline-name">Unknown Profile Fixture<\/span>/);
  assert.doesNotMatch(sourceOnly, /href="\/subject\/person"/);
  assert.match(sourceOnly, /OpenAustralia parliamentary service records/);
  assert.doesNotMatch(profileHTML(houseSeat('Bradfield'), '2025-05-03'), /Also represents you/);
});

test('historical electorate metadata does not ask readers to wait for a current roster', async () => {
  const { workerFetch } = await import('./helpers/worker-fetch.mjs');
  const response = await workerFetch(houseSeat('Higgins').url);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.ok(html.includes('Historical electorate'));
  assert.ok(!html.includes('No verified representative for this electorate yet'));
});

test('each result explains the vote base and links the published count sources for that contest only', () => {
  const seat = houseSeat('Bradfield');
  const contest = seat.elections.find(c => c.election.poll_date === '2025-05-03');
  const result = (detail, c) => profileHTML({ ...detail, elections: [c] }).split('class="ui-disclosure-body el-election-body"')[1].split('</details>')[0];
  const html = result(seat, contest);
  assert.match(html, /112,202 formal votes/);
  assert.match(html, /HouseFirstPrefsByCandidateByVoteTypeDownload-31496\.csv/);
  assert.match(html, /HouseTcpByCandidateByVoteTypeDownload-31496\.csv/);
  assert.doesNotMatch(html, /27966\.csv/);
  const by = houseSeat('Farrer');
  const byHtml = result(by, by.elections.find(c => c.election.poll_date === '2026-05-09'));
  assert.match(byHtml, /101,286 formal votes/);
  assert.equal(byHtml.match(/HouseDivisionPage-31633-118\.htm/g)?.length, 1);
  const conflict = structuredClone(contest);
  conflict.candidates[0].votes[0].denominator++;
  assert.doesNotMatch(result(seat, conflict), /formal votes/);
  assert.doesNotMatch(result(seat, { ...contest, status: 'provisional' }), /formal votes/);
  const gap = structuredClone(contest);
  gap.candidates[0].votes = [];
  assert.doesNotMatch(result(seat, gap), /formal votes/);
  const missing = structuredClone(seat);
  for (const s of Object.values(missing.sources)) s.url = 'javascript:bad()';
  assert.doesNotMatch(result(missing, contest), /javascript:|AEC first preferences/);
});
