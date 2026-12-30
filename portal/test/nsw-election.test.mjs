import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {workerFetch} from './helpers/worker-fetch.mjs';
import {JSDOM} from 'jsdom';

const path = '/nsw-election-2027';
const data = JSON.parse(readFileSync(new URL('../src/nsw-2023.json', import.meta.url)));
const sitemap = name => readFileSync(new URL(`../public/crawl/sitemaps/${name}-1.xml`, import.meta.url), 'utf8');

test('all NSW seats and only declared 2023 results are discoverable without scripts', async () => {
  const response = await workerFetch(path);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-robots-tag'), 'all');
  const dom = new JSDOM(await response.text());
  const doc = dom.window.document;
  assert.match(doc.querySelector('main').textContent, /Saturday 13 March 2027/);
  assert.equal(doc.querySelectorAll('.nsw-seats a').length, 93);
  assert.equal(Object.keys(data).length, 93);
  assert.ok(sitemap('static').includes(path+'</loc>'));
  const seats = sitemap('electorates');
  for (const [slug, district] of Object.entries(data)) {
    assert.ok(doc.querySelector(`.nsw-seats a[href="${path}/${slug}"]`)?.textContent.startsWith(district.name));
    assert.ok(seats.includes(path+'/'+slug+'</loc>'));
    assert.equal(district.candidates.filter(c => c.name === district.winner).length, 1);
    assert.equal(district.candidates.reduce((n,c) => n+c.votes,0), district.formal);
    assert.equal(((district.formal+district.informal)*100/district.enrolled).toFixed(2)+'%', district.turnout);
  }
  dom.window.close();
});

test('district and member searches stay out of the index and keep the hub canonical', async () => {
  for (const q of ['clancy','albury','<script>']) {
    const response = await workerFetch(path+'?q='+encodeURIComponent(q));
    assert.equal(response.headers.get('x-robots-tag'), 'noindex');
    const dom = new JSDOM(await response.text());
    const doc = dom.window.document;
    assert.equal(doc.querySelector('link[rel=canonical]').href,'https://opax.com.au'+path);
    assert.equal(doc.querySelector('.nsw-seats a')?.getAttribute('href'), q.includes('<') ? undefined : path+'/albury');
    dom.window.close();
  }
  const page = await workerFetch(path+'/albury');
  assert.equal(page.status,200);
  const html = await page.text();
  assert.match(html,/Elected in 2023/);
  assert.match(html,/26,368/);
  assert.match(html,/Nominations close at noon on 24 February/);
  assert.match(html,/\/subject\/electorate\/nsw-nsw-la-nsw-albury/);
  assert.match(html,/\/subject\/person\/justin-clancy/);
  const seat = await (await workerFetch('/subject/electorate/nsw-nsw-la-nsw-albury')).text();
  assert.match(seat,/href="\/nsw-election-2027\/albury"/);
  assert.doesNotMatch(seat,/Verified 2026-/);
  assert.equal((await workerFetch(path+'/unknown-seat')).status,404);
});

test('district finder accepts a past candidate in spoken order and labels the ballot year', async () => {
  for (const [query,slug,match] of [
    ['Stuart Ayres','penrith','2023 candidate · AYRES Stuart'],
    ['AYRES, Stuart','penrith','2023 candidate · AYRES Stuart'],
    ['O’Neill','coogee',"Marjorie O'Neill"],
    ['oneill','coogee',"Marjorie O'Neill"],
    ['   Winston   Hills ','winston-hills','Winston Hills'],
  ]) {
    const doc = new JSDOM(await (await workerFetch(path+'?q='+encodeURIComponent(query))).text()).window.document;
    const district = doc.querySelector(`.nsw-seats a[href="${path}/${slug}"]`);
    assert.ok(district?.textContent.includes(match),query);
    if (slug !== 'penrith') assert.match(district.textContent,/3 Dec 2026/);
    doc.defaultView.close();
  }
  const empty = new JSDOM(await (await workerFetch(path+'?q=!!!')).text()).window.document;
  assert.equal(empty.querySelectorAll('.nsw-seats a').length,0);
  assert.ok(empty.querySelector('main a[href$="/find-my-electorate"]'));
  empty.defaultView.close();
});

test('declared winner and first count are distinct on all five NSW preference reversals', async () => {
  const reversed = Object.entries(data).filter(([,s])=>s.winner !== s.candidates[0].name);
  assert.equal(reversed.length,5);
  for (const [slug,s] of [...reversed,['albury',data.albury]]) {
    const doc = new JSDOM(await (await workerFetch(path+'/'+slug)).text()).window.document;
    const outcome = doc.querySelector('.nsw-outcome').textContent;
    assert.ok(outcome.includes(s.winner));
    const first = s.candidates[0];
    if (first.name !== s.winner) {
      const winner = s.candidates.find(c=>c.name===s.winner);
      assert.ok(outcome.includes(first.name));
      assert.ok(outcome.includes((first.votes-winner.votes).toLocaleString('en-AU')+' more first preferences'));
      assert.match(outcome,/after preferences/);
    } else {
      assert.doesNotMatch(outcome,/after preferences|more first preferences/);
    }
    assert.ok(doc.querySelector('a[href$="/dop/dop"]'));
    assert.equal(doc.querySelectorAll('tbody tr').length,s.candidates.length);
    doc.defaultView.close();
  }
});
