// The Victorian election (28 November 2026) is over and its web pages are off the site. Production sets
// VIC_ELECTION_HUB_ENABLED to "false" and keeps VIC_ELECTION_APP_ENABLED "true" (wrangler.jsonc):
//  - every old election page answers 301 to a standing record, so links in press and partner pages
//    never reach a not-found page;
//  - the app's three routes keep answering 200, as the installed app builds expect (their own gate;
//    test/app-vic-election.test.mjs holds their response pins), and only with that gate off do they
//    answer exactly 404 {"error":"not_published"} with no-store (docs/IOS-API-CONTRACT.md);
//  - no menu, shortcut, About or press section, sitemap or llms.txt entry names the election pages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { JSDOM } from 'jsdom';
import { workerFetch } from './helpers/worker-fetch.mjs';

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const config = ts.parseConfigFileTextToJson('wrangler.jsonc', read('../wrangler.jsonc')).config;
const OFF = { VIC_ELECTION_HUB_ENABLED: config.vars.VIC_ELECTION_HUB_ENABLED, VIC_ELECTION_APP_ENABLED: config.vars.VIC_ELECTION_APP_ENABLED };
const manifest = JSON.parse(read('../public/electorates/manifest.json'));
const seats = JSON.parse(read('../public' + manifest.index_url)).electorates;
const hub = JSON.parse(read('../../scripts/hubs/vic-election-2026.json'));
const slug = name => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

test('production retires the web hub and keeps the app endpoint; staging publishes neither', () => {
  assert.deepEqual(OFF, { VIC_ELECTION_HUB_ENABLED: 'false', VIC_ELECTION_APP_ENABLED: 'true' });
  const staging = config.env.staging.vars;
  assert.deepEqual([staging.VIC_ELECTION_HUB_ENABLED, staging.VIC_ELECTION_APP_ENABLED], ['false', 'false']);
});

const APP_ROUTES = ['/api/app/v1/vic-election', '/api/app/v1/vic-election/seat/albert-park', '/api/app/v1/vic-election/find?q=3350'];
test('with the hub off, the app routes still answer 200 on production\'s values', { skip: !existsSync(new URL('../public/hubs/vic-election-2026.json', import.meta.url)) && 'hub data not built' }, async () => {
  for (const path of APP_ROUTES) {
    const response = await workerFetch(path, OFF);
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get('content-type'), /^application\/json\b/, path);
    assert.equal((await response.json()).schema_version, 1, path);
  }
  // The app payload keeps its authorisation line: the app contract carries it.
  assert.match((await (await workerFetch(APP_ROUTES[0], OFF)).json()).authorisation, /^Authorised by /);
});

test('with their own gate off, the app routes answer exactly the documented disabled state', async () => {
  for (const path of APP_ROUTES) {
    for (const method of ['GET', 'HEAD']) {
      const response = await workerFetch(path, { ...OFF, VIC_ELECTION_APP_ENABLED: 'false' }, { method });
      assert.equal(response.status, 404, path);
      assert.match(response.headers.get('content-type'), /^application\/json\b/, path);
      assert.equal(response.headers.get('cache-control'), 'no-store', path);
      assert.equal(response.headers.get('location'), null, path);
      assert.equal(await response.text(), method === 'HEAD' ? '' : '{"error":"not_published"}', path);
    }
  }
});

test('every district and region page moves to that seat\'s electorate record', async () => {
  const names = [...hub.districts, ...hub.regions];
  assert.equal(names.length, 96);
  for (const { name, kind } of names) {
    const response = await workerFetch(`/vic-election-2026/${slug(name)}`, OFF);
    const seat = seats.find(s => s.jurisdiction === 'vic' && s.chamber === (kind === 'district' ? 'vic_la' : 'vic_lc') && s.name === name);
    assert.ok(seat, name);
    assert.equal(response.status, 301, name);
    assert.equal(response.headers.get('location'), seat.url, name);
  }
});

test('the hub and every other election page move to the Victorian electorate list, dropping all incoming parameters', async () => {
  const moved = async (path, init) => { const r = await workerFetch(path, OFF, init); return [r.status, r.headers.get('location')]; };
  for (const path of ['/vic-election-2026', '/vic-election-2026/', '/vic-election-2026?place=Kew', '/VIC-Election-2026', '/vic-election-2026/party-example-party',
    '/vic-election-2026/no-such-seat', '/vic-election-2026/a/b', '/vic-election-2026/%E0%A4%A'])
    assert.deepEqual(await moved(path), [301, '/subject/electorate?jur=vic'], path);
  assert.deepEqual(await moved('/vic-election-2026/albert-park?utm_source=x'), [301, '/subject/electorate/vic-vic-la-vic-albert-park']);
  assert.deepEqual(await moved('/vic-election-2026/Albert-Park/', { method: 'HEAD' }), [301, '/subject/electorate/vic-vic-la-vic-albert-park']);
  assert.deepEqual(await moved('/vic-election-2026/western-victoria'), [301, '/subject/electorate/vic-vic-lc-vic-western-victoria']);
  // One hop from the public hosts: the canonical origin is in the target.
  for (const host of ['https://opax.com.au', 'https://www.opax.com.au', 'http://www.opax.com.au'])
    assert.deepEqual(await moved(host + '/vic-election-2026/albert-park'), [301, 'https://opax.com.au/subject/electorate/vic-vic-la-vic-albert-park'], host);
  const victoria = await workerFetch('/subject/electorate?jur=vic', OFF);
  assert.equal(victoria.status, 200);
  const html = await victoria.text();
  assert.match(html, /Official 2026 results from the Victorian Electoral Commission/);
  assert.match(html, /href="https:\/\/www.vec.vic.gov.au\/results\/2026-results"/);
  assert.match(html, /href="\/subject\/electorate\/vic-vic-la-vic-albert-park"/);
  assert.doesNotMatch(html, /href="\/subject\/electorate\/(?!vic-)/);
  // The targets are pages the site serves.
  for (const target of ['/subject/electorate', '/subject/electorate/vic-vic-la-vic-albert-park', '/subject/electorate/vic-vic-lc-vic-western-victoria'])
    assert.equal((await workerFetch(target, OFF)).status, 200, target);
});

test('the hub\'s data files and sitemap stay not found', async () => {
  for (const path of ['/hubs/vic-election-2026.json', '/hubs/vic-election-2026-places.json', '/sitemaps/vic-election-1.xml']) {
    const response = await workerFetch(path, OFF);
    assert.equal(response.status, 404, path);
    assert.equal(response.headers.get('location'), null, path);
  }
});

test('no menu, shortcut, About or press section names the election pages', () => {
  const dom = new JSDOM('<!doctype html><html data-nav-gates="vic-election reports"><body><nav id="primary-nav"><ul class="nav-list"></ul></nav><dialog id="nav-drawer"><div class="sheet-nav"></div></dialog><nav id="footer-index"></nav></body></html>', { runScripts: 'outside-only' });
  dom.window.fetch = () => new Promise(() => {});
  dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
  dom.window.eval(read('../public/navigation.js'));
  const nav = dom.window.OpaxNavigation;
  const links = [...nav.groups.flatMap(g => g.columns.flatMap(c => [...(c.section ? [c.section] : []), ...c.links])), ...nav.footerOnly];
  assert.ok(links.length > 20);
  assert.ok(links.every(link => !/vic-election/.test(link.href)));
  assert.doesNotMatch(dom.window.document.body.innerHTML, /vic-election|Victorian election/);
  for (const file of ['navigation.js', 'index.html', 'press.html', 'app-banner.js', 'electorates.js'])
    assert.doesNotMatch(read('../public/' + file), /\/vic-election-2026|Victorian election 2026/, file);
  // The one remaining address in next-steps.js belongs to the retired hub's own district block.
  assert.doesNotMatch(read('../public/next-steps.js').split('export function vicDistrictNextSteps')[0], /vic-election/);
});

test('ordinary Victorian pages carry no electoral authorisation', async () => {
  for (const path of ['/subject/electorate/vic-vic-la-vic-albert-park', '/subject/electorate/vic-vic-lc-vic-western-victoria']) {
    const html = await (await workerFetch(path, OFF)).text();
    assert.doesNotMatch(html, /Authorised by|class="authorisation/, path);
  }
  for (const file of ['../src/og.ts', '../src/daily-post.ts', '../public/app.js', '../public/electorates.js'])
    assert.doesNotMatch(read(file), /VIC_ELECTION_AUTHORISATION_LINE|vicElectionMaterial|vicMemberAuthorisationHTML|vicElectionFooterHTML/, file);
});
