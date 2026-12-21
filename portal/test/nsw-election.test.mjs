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
