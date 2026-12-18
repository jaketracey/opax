import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {loadWorker, offline} from './worker-harness.mjs';
import {stateContractHref} from '../public/state-contracts-table.js';
import {stateContractSnapshot} from '../../scripts/state_contract_snapshot.mjs';
import {tableDatabase} from './table-d1-harness.mjs';

test('contract previews identify the same disclosure as the page, even after a cache hit', async t => {
  const previous = globalThis.caches;
  t.after(offline());
  t.after(() => { globalThis.caches = previous; });
  const cache = new Map();
  globalThis.caches = {default: {
    match: async key => cache.get(key.url)?.clone(),
    put: async (key, value) => cache.set(key.url, value),
  }};
  const rows = (await stateContractSnapshot()).filter(({row}) => ['tas:14909', 'tas:14917', 'nt:tgen:channel-island-battery'].includes(row.id));
  const local = await tableDatabase({memorySQL:true, datasets:{'state-contracts':rows}});
  t.after(() => local.close());
  const worker = await loadWorker(new URL('../src/index.ts', import.meta.url).pathname, new URL('../public/', import.meta.url).pathname);
  worker.env.TABLE_DB = local.db;
  const page = await worker.fetch(stateContractHref('tas:14909') + '&utm_source=facebook');
  assert.equal(page.status, 200);
  const dom = new JSDOM(await page.text());
  const meta = name => dom.window.document.querySelector(`meta[property="og:${name}"]`).content;
  const image = new URL(meta('image'));
  assert.equal(meta('url'), 'https://opax.com.au/money/state-contracts?record=tas%3A14909');
  assert.equal(image.pathname, '/og/money/state-contracts.png');
  assert.equal(image.searchParams.get('record'), 'tas:14909');
  assert.equal(image.searchParams.has('utm_source'), false);
  dom.window.close();

  // The offline Worker harness returns the specification handed to the image renderer.
  const png = await worker.fetch(image.pathname + image.search);
  assert.equal(png.headers.get('x-opax-card'), 'tas:14909');
  const card = await png.json();
  assert.equal(card.title, 'Principal Contractor - Northern Heart Centre');
  assert.equal(card.kicker, 'TAS contract · Award date 26 Nov 2026');
  assert.deepEqual(card.stat, {value:'$64.0m', label:'Total contract value'});
  assert.deepEqual(card.lines, ['Fairbrother Pty Ltd', 'Department of Health']);

  const jpg = '/og/money/state-contracts.jpg?record=';
  const get = id => worker.fetch(jpg + encodeURIComponent(id));
  const award = await get('tas:14909');
  assert.equal(award.headers.get('content-type'), 'image/jpeg');
  assert.equal(award.headers.get('x-opax-og'), '/money/state-contracts');
  assert.deepEqual(await award.json(), card);
  const estimate = await get('tas:14917');
  assert.equal(estimate.headers.get('x-opax-card'), 'tas:14917');
  assert.equal((await estimate.json()).stat.label, 'Estimated total excluding the extension option');
  assert.equal((await (await get('nt:tgen:channel-island-battery')).json()).stat.value, 'Not recorded');
  const hit = await worker.fetch(jpg + 'tas%3A14909', {method:'HEAD'});
  assert.equal(hit.headers.get('x-opax-cache'), 'HIT');
  assert.equal(hit.headers.get('x-opax-card'), 'tas:14909');

  for (const path of [jpg, jpg+'tas:404', jpg+'tas:14909&record=tas:14917', jpg+'tas:14909&program=other',
    '/og/money/state-contracts.png?record=unknown', '/og/home.jpg?record=tas:14909']) {
    const response = await worker.fetch(path);
    assert.equal(response.status, 404, path);
    assert.equal(response.headers.get('x-opax-card'), null);
  }
  // Even a cached card must be refused if its source now supplies another record.
  worker.env.TABLE_DB = {prepare: () => ({bind: () => ({first: async () => rows.find(({row}) => row.id === 'tas:14917').row})})};
  assert.equal((await get('tas:14909')).status, 404);
});
