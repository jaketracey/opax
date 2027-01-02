import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {declarationFor, VIC_DECLARATIONS} from '../public/vic-term.js';
import {shortDate} from '../public/format.js';
import {profileHTML, directorySpec} from '../public/electorates.js';
import {workerFetch} from './helpers/worker-fetch.mjs';
import {projectDeclarations} from '../../scripts/build_vic_election.mjs';

const read = async path => JSON.parse(await readFile(new URL('../public' + path, import.meta.url), 'utf8'));
const data = await read(VIC_DECLARATIONS);
const config = await read('/../../scripts/hubs/vic-election-2026.json');
// Simulate the transition with the outgoing roster even after the new roster arrives.
const manifest = { index_url: `/electorates/releases/${config.roster_release}/index.json` };
const seats = (await read(manifest.index_url)).electorates.filter(s => s.jurisdiction === 'vic' && s.status === 'current');
const district = seats.find(s => s.name === 'Albert Park');
const region = seats.find(s => s.name === 'Southern Metropolitan');
const source = await read('/../../scripts/hubs/vic-results-2026.json');
const ballot = await read('/../../scripts/hubs/vic-candidates-2026.json');

test('every Victorian seat has a declared result that agrees with the source and ballot', async () => {
  assert.equal(Object.keys(source.sha256).length,98);
  assert.equal(seats.length,96);
  assert.deepEqual(projectDeclarations(source,[...config.districts,...config.regions],ballot), data);
  const rows = seats.map(s => declarationFor(s, data));
  assert.ok(rows.every(Boolean));
  assert.equal(rows.flatMap(r => r.members).length,128);
  assert.equal(rows.filter(r => r.votes && r.margin === +(r.share-50).toFixed(2)).length,88);
  assert.equal(declarationFor({...district, status:'historical'},data),null);
  const available = Date.parse(data.fetched+'T00:00:00+11:00');
  assert.equal(declarationFor(district,data,available-1),null);
  assert.equal(declarationFor(district,data,available).fetched,data.fetched);
  assert.equal(declarationFor(district,{...data,fetched:'2027-02-30'},Date.UTC(2027,3,1)),null);
  const duplicate = structuredClone(data);
  const members = duplicate.seats[region.name].members;
  members[4] = members[0];
  assert.equal(declarationFor(region,duplicate),null);
  const invalid = structuredClone(source);
  invalid.districts[district.name].general.elected = 'Unknown';
  assert.throws(() => projectDeclarations(invalid,[...config.districts,...config.regions],ballot), /Invalid VEC elected/);
  for (const change of [{url:'https://example.org'}, {votes:0}, {members:[]}, {chamber:'vic_lc'}]) {
    const broken = structuredClone(data);
    Object.assign(broken.seats[district.name],change);
    assert.equal(declarationFor(district,broken),null);
  }
});

test('declarations survive the retired hub redirect and stay separate from representation on a date', async () => {
  const env = {VIC_ELECTION_HUB_ENABLED:'false', VIC_ELECTION_APP_ENABLED:'true'};
  for (const seat of [district,region]) {
    const row = declarationFor(seat,data), detail = await read(seat.detail_url);
    const profile = JSDOM.fragment(profileHTML(detail,'',{declaration:row,councilEnded:true}));
    const declared = profile.querySelector('#el-declaration');
    assert.equal(declared.querySelectorAll('li').length,row.members.length);
    assert.equal(declared.querySelector('time').dateTime,data.fetched);
    assert.equal(declared.querySelector('time').textContent,shortDate(data.fetched));
    assert.equal(declared.querySelector('a').href,row.url);
    assert.match(profile.querySelector('#el-held').textContent,/expired on 3 November 2026/);
    if (seat === district) assert.match(declared.textContent,/52.08%.*47.92%.*The Greens/);
    assert.doesNotMatch(profileHTML(detail,'2026-04-01',{declaration:row}),/el-declaration/);
    const response = await workerFetch(seat.url,env);
    assert.equal(response.status,200);
    const first = new JSDOM(await response.text()).window.document.querySelector('#prerender');
    for (const m of row.members) assert.ok(first.textContent.includes(m.name));
    assert.ok(first.querySelector('a[href="'+row.url+'"]'));
    assert.equal(first.querySelector('time').dateTime,data.fetched);
    assert.match(first.textContent,/Results checked/);
    assert.doesNotMatch(first.textContent,/0 election contests/);
    const dated = await workerFetch(seat.url+'?asof=2026-04-01',env);
    assert.doesNotMatch(await dated.text(), /elected on 28 November 2026|<title>[^<]*2026 Victorian election/i);
  }
  const app = await (await workerFetch('/api/app/v1/vic-election',env)).json();
  assert.equal(app.state,'results_final');
  assert.equal(app.current_results.districts.length,88);
});

test('party, name and result filters use declared winners during the roster gap', async t => {
  t.mock.method(globalThis,'fetch',async path => Response.json(path === '/electorates/manifest.json' ? manifest : await read(path)));
  const spec = await directorySpec();
  const seat = spec.items.find(e => e.url === district.url);
  assert.ok(spec.filters.find(f => f.key === 'results').test(seat));
  assert.ok(spec.filters.find(f => f.key === 'party').test(seat,'Liberal'));
  assert.match(spec.text(seat), /Andrew COOK/);
  assert.match(spec.row(seat),/Elected 28 November 2026/);
  assert.doesNotMatch(spec.row(seat),/No election results yet/);
});

test('legacy seat addresses lead directly to the matching, source-linked permanent result', async () => {
  const env = {VIC_ELECTION_HUB_ENABLED:'false'};
  for (const seat of seats) {
    const row = declarationFor(seat, data);
    const slug = seat.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const redirect = await workerFetch('/vic-election-2026/' + slug, env);
    const location = redirect.headers.get('location');
    assert.equal(redirect.status, 301, seat.name);
    assert.equal(location, seat.url, seat.name);
    const page = await workerFetch(location, env);
    assert.equal(page.status, 200, seat.name);
    const html = await page.text();
    const title = /<title>([^<]+)<\/title>/.exec(html)[1];
    assert.ok(title.length <= 65 && title.includes(seat.name) && title.includes('2026 Victorian election'), title);
    const canonical = /<link rel="canonical" href="([^"]+)"/.exec(html)[1];
    assert.equal(canonical, 'https://opax.com.au' + seat.url);
    const block = html.match(/<section id="prerender"[^>]*>(.*?)<\/section>/s)[1];
    const text = JSDOM.fragment(block);
    const links = new Set([...text.querySelectorAll('a[href]')].map(link => link.href));
    assert.ok(links.has(row.url), seat.name);
    assert.ok(text.textContent.includes('28 November 2026'), seat.name);
    assert.ok(links.has('https://www.parliament.vic.gov.au/members/member-search/'), seat.name);
    const winners = [...text.querySelectorAll('li strong')].map(el => el.textContent);
    assert.deepEqual(winners, row.members.map(m => m.name), seat.name);
    if (seat.chamber === 'vic_la') {
      assert.equal(text.querySelector('li strong a').href, row.url);
      const share = row.share.toFixed(2) + '%';
      assert.ok(text.textContent.includes(share), seat.name);
      assert.ok(html.match(/<meta name="description" content="([^"]+)"/)[1].includes(share + ' after preferences'), seat.name);
    } else {
      assert.equal(winners.length, 5);
      assert.doesNotMatch(text.textContent, /after preferences/i);
    }
  }
});
