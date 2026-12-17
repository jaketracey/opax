import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { loadWorker, offline, outbound } from './worker-harness.mjs';
import { searchCatalog } from '../src/catalog-search.ts';
import { explainerPages } from '../src/explainers.ts';

const origin = 'https://opax.com.au';
const root = new URL('../public/', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const restore = offline();
test.after(restore);
const worker = await loadWorker(fileURLToPath(new URL('../src/index.ts', import.meta.url)), fileURLToPath(root));
const grant = '/explainers/screenwest-lotterywest-grant';
const hospital = '/explainers/launceston-hospital-mental-health-contract';
const speeches = '/explainers/henry-pike-negative-gearing';
async function page(path) {
  const response = await worker.fetch(path);
  assert.equal(response.status, 200, path);
  return new JSDOM(await response.text(), {url: origin + path}).window.document;
}

test('the explainer index, SSR pages and crawl catalogue agree, including the sources in the article schema', async () => {
  const index = await page('/explainers');
  const links = [...index.querySelectorAll('main h2 a')].map(a => a.pathname);
  assert.deepEqual(['/explainers', ...links], explainerPages.map(p => p.path));
  for (const path of [grant, hospital, speeches]) assert.ok(links.includes(path));
  const sitemap = read('crawl/sitemaps/topics-reports-1.xml');
  for (const {path, lastmod} of explainerPages) {
    assert.ok(sitemap.includes(`<loc>${origin}${path}</loc><lastmod>${lastmod}</lastmod>`));
    const doc = await page(path + '?utm_source=test');
    assert.equal(doc.querySelectorAll('main h1').length, 1);
    assert.equal(doc.querySelector('link[rel=canonical]').href, origin + path);
    assert.equal(doc.title, doc.querySelector('main h1').textContent + ' · OPAX');
    assert.equal(doc.querySelector('meta[property="og:url"]').content, origin + path);
    assert.equal(doc.querySelector('meta[name=robots]'), null);
    assert.equal(doc.querySelector('script[src^="/app.js"], script[src^="/spa-"]'), null);
    assert.ok(doc.querySelector('link[href^="/explainers.css"]'));
    if (path === '/explainers') continue;
    const schema = JSON.parse(doc.querySelector('#ld-page').textContent)['@graph'];
    const article = schema.find(node => node['@type'] === 'Article');
    assert.equal(article.dateModified, lastmod);
    assert.equal(article.description, doc.querySelector('main .ui-lede').textContent);
    const sources = [...doc.querySelectorAll('article .ex-evidence a[href^="https://"]')].map(a => a.href);
    assert.equal(sources.length, 2);
    assert.deepEqual(article.citation, sources);
    assert.deepEqual([...doc.querySelectorAll('article details li a')].map(a => a.href), sources);
    assert.ok(doc.querySelector('main a[href="/explainers"]'));
  }
  assert.equal(outbound.length, 0);
});

test('readers can find all four clean addresses in the published page search', async () => {
  for (const [q, path] of [['Screenwest', grant], ['Launceston mental health', hospital], ['negative gearing', speeches], ['public records explained', '/explainers']]) {
    const result = await searchCatalog(new URL('/api/search-all?' + new URLSearchParams({q,kind:'page',per:'20'}), origin), worker.env.ASSETS);
    assert.equal(result.results.filter(row => row.href === path).length, 1);
  }
});

test('unknown, malformed and deeper paths have no indexable page and trailing slashes resolve cleanly', async () => {
  for (const path of ['/explainers/private', '/explainers/%ZZ', grant + '/extra', '/explainers/__proto__']) {
    const result = await worker.fetch(path);
    assert.equal(result.status, 404);
    assert.equal(result.headers.get('x-robots-tag'), 'noindex');
    assert.doesNotMatch(await result.text(), /rel="canonical"/);
  }
  for (const path of ['/explainers', hospital]) {
    const slash = await worker.fetch(path + '/');
    assert.equal(slash.headers.get('location'), origin + path);
    const head = await worker.fetch(path, {method:'HEAD'});
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');
    const cached = await worker.fetch(path, {headers:{'if-none-match':head.headers.get('etag')}});
    assert.equal(cached.status, 304);
  }
});

test('Screenwest preserves the unit on each source, page locators and the approval/payment distinction', async () => {
  const doc = await page(grant);
  const facts = JSON.parse(read('agency-reports/funding.json')).facts;
  const rows = [...doc.querySelectorAll('article .ex-evidence')];
  assert.deepEqual(rows.map(r => r.querySelector('.ex-figure').textContent), ['$10.8 million', '10,800 × $1,000']);
  for (const [i, row] of rows.entries()) {
    const [pdf, record] = row.querySelectorAll('a');
    const fact = facts.find(f => f.source_url === pdf.href && f.counterparty === ['Lotterywest','Screenwest'][i]);
    assert.equal(fact.metric, ['funding_received','grant_expenditure'][i]);
    assert.equal(fact.unit, ['millions_of_dollars','thousands_of_dollars'][i]);
    assert.equal(fact.value * [1e6,1e3][i], 10_800_000);
    assert.equal(pdf.hash, '#page=' + fact.page);
    assert.equal(record.pathname, '/report/agency-report-' + fact.report_id);
  }
  assert.match(doc.querySelector('article').textContent, /approves the grant[\s\S]*conditions[\s\S]*count the grant twice/);
});

test('Launceston distinguishes the procurement, GST, period and second award from any payments', async () => {
  const doc = await page(hospital);
  const [mental, heart] = doc.querySelectorAll('article .ex-evidence');
  assert.equal(mental.querySelector('a').href, 'https://www.tenders.tas.gov.au/ContractAwarded/Details/14893');
  assert.equal(new URL(mental.querySelectorAll('a')[1].href).searchParams.get('record'), 'tas:14893');
  assert.equal(Number(mental.querySelector('.ex-figure').textContent.replace(/[$,]/g, '')), 64_798_680 + 6_479_868);
  assert.match(doc.querySelector('.ui-lede').textContent, /VOS Construction and Joinery Pty Ltd.*two bids/);
  assert.match(mental.textContent, /IS-912 · Awarded 23 November 2026[\s\S]*\$71,278,548[\s\S]*20 January 2027 to 16 January 2029/);
  assert.match(heart.textContent, /IS-905[\s\S]*\$64,045,206\.50[\s\S]*Fairbrother/);
  assert.equal(heart.querySelector('a').href, 'https://www.tenders.tas.gov.au/ContractAwarded/Details/14909');
  assert.equal(new URL(heart.querySelectorAll('a')[1].href).searchParams.get('record'), 'tas:14909');
  assert.match(doc.querySelector('article').textContent, /\$64,798,680 before GST[\s\S]*\$6,479,868 in GST[\s\S]*paid either builder/);
});

test('the two sentences match Pike’s reviewed contributions and the proof label stays with the November speech', async () => {
  const doc = await page(speeches);
  // House XML contributions 2024-02-12.136.1 and 2026-11-26.58.2, member/781.
  // Keep these checks independent of the rotating social selection.
  const quotes = ['Are we going to see changes to negative gearing?',
    "This is the government that promised that they wouldn't touch negative gearing or CGT."];
  assert.match(doc.querySelector('h1').textContent, /Henry Pike/);
  for (const [i, row] of [...doc.querySelectorAll('article .ex-evidence')].entries()) {
    const source = row.querySelector('a');
    assert.equal(row.querySelector('blockquote').textContent, '“' + quotes[i] + '”');
    assert.equal(row.querySelector('blockquote').cite, source.href);
    assert.equal(source.origin, 'https://parlinfo.aph.gov.au');
    assert.ok(decodeURIComponent(source.href).includes('Dataset:hansardr,hansardr80 Date:' + ['12/2/2024','26/11/2026'][i]));
    assert.equal(row.querySelectorAll('a')[1].href, origin + '/doc/speech-' + [1571703,1635640][i]);
    assert.match(row.textContent, /House of Representatives/);
    assert.equal(row.textContent.includes('Proof Hansard'), i === 1);
    assert.equal(row.querySelector('h2').textContent, ['12 February 2024','26 November 2026'][i]);
  }
  assert.match(doc.querySelector('article').textContent, /may be corrected/);
});
