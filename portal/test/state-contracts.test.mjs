import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import { shortDate } from '../public/format.js';
import { contractResultsHref, mountStateContracts, STATE_CONTRACTS_PATH } from '../public/state-contracts-table.js';
import { stateContractSnapshot } from '../../scripts/state_contract_snapshot.mjs';
import { tableDatabase } from './table-d1-harness.mjs';
import { tableApi } from '../src/table-api.ts';
const bundle = await build({
  stdin: { contents: "export {stateContractsPage} from './src/state-contracts'; export {tool as contracts} from './src/tools/contracts';",
    resolveDir: new URL('../', import.meta.url).pathname },
  bundle: true, write: false, platform: 'node', format: 'esm',
});
const {stateContractsPage, contracts} = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));

const receipt = JSON.parse(await readFile(new URL('../public/state-contracts/manifest.json', import.meta.url)));
const awards = await stateContractSnapshot();

test('the state snapshot keeps source totals, provenance and qualified values', () => {
  assert.equal(awards.length, receipt.count);
  assert.equal(awards.filter(({row}) => row.jurisdiction === 'QLD').length, 72542);
  assert.equal(awards.filter(({row}) => row.jurisdiction === 'ACT' && row.amount === null).length, 86);
  const tas = awards.find(({row}) => row.id === 'tas:14917').row;
  assert.equal(tas.amount, 251368);
  assert.equal(tas.value_basis, 'Estimated total excluding the extension option');
  assert.equal(tas.url, 'https://www.tenders.tas.gov.au/ContractAwarded/Details/14917');
});

test('the state table, website and contracts tool find a cited award without mixing jurisdictions', async () => {
  const selected = awards.filter(({row}) => ['tas:14917', 'tas:14918', 'act:pfs5-8d64:1'].includes(row.id));
  const local = await tableDatabase({ memorySQL: true, datasets: { 'state-contracts': selected } });
  try {
    const env = {TABLE_DB: local.db, ASSETS: {fetch: async () => Response.json(receipt)}};
    const url = new URL('https://opax.com.au/api/table/state-contracts');
    url.searchParams.set('f.jurisdiction', JSON.stringify(['TAS']));
    url.searchParams.set('q', 'perinatal');
    const page = await (await tableApi(new Request(url), env)).json();
    assert.equal(page.total, 1);
    assert.equal(page.rows[0].id, 'tas:14917');
    const output = await contracts.handler(env, {jurisdiction:'tas', query:'perinatal'});
    assert.equal(output.rows[0].amount_aud, 251368);
    assert.equal(output.citations[1].url, page.rows[0].url);
    assert.equal(output.rows[0].full_record_url, 'https://opax.com.au/money/state-contracts?record=tas%3A14917');
    assert.equal(output.citations[0].url, output.list);
    assert.deepEqual(Object.fromEntries(new URL(output.list).searchParams), {
      't.f.jurisdiction':'["TAS"]', 't.q':'perinatal', 't.sort':'amount:desc',
    });
    const html = await stateContractsPage(new URL('https://opax.com.au/money/state-contracts'), env,
      (title, description, links) => `<h1>${title}</h1><p>${description}</p>${links}`);
    assert.equal(html.status, 200);
    assert.match(html.prerender, /Digital Perinatal Mental Health Screening/);
    assert.match(html.prerender, /Estimated total excluding the extension option/);
  } finally { await local.close(); }
});

test('following a published ABN finds the same number across jurisdictions, excluding incidental mentions', async t => {
  const abn = '31010545267';
  const matches = awards.filter(({row}) => row.supplier_abn === abn);
  const sample = matches.find(({row}) => row.id === 'act:pfs5-8d64:1332').row;
  const other = {...sample, id:'act:other', title:'Reference ' + abn, supplier_abn:abn + '1'};
  const local = await tableDatabase({memorySQL:true, datasets:{'state-contracts':[...matches, {row:other}]}});
  t.after(() => local.close());
  const env = {TABLE_DB:local.db, ASSETS:{fetch:async () => Response.json(receipt)}};
  const record = async id => {
    const url = new URL(STATE_CONTRACTS_PATH, 'https://opax.com.au');
    url.searchParams.set('record', id);
    const page = await stateContractsPage(url, env, (_title,_desc,body) => body);
    return new JSDOM(page.prerender, {url}).window.document;
  };
  const link = (await record(sample.id)).querySelector('.state-contract-record dd a');
  assert.ok(link);
  const url = new URL(link.href);
  assert.equal(url.pathname, STATE_CONTRACTS_PATH);
  assert.deepEqual(Object.fromEntries(url.searchParams), {'t.q':'ABN 31 010 545 267'});
  const list = await stateContractsPage(url, env, () => '');
  const doc = new JSDOM(list.prerender).window.document;
  const page = JSON.parse(doc.querySelector('[data-dt-page]').textContent);
  assert.equal(page.total, matches.length);
  assert.deepEqual(page.facets.jurisdiction.map(f=>f.value).sort(), ['ACT','NSW','QLD']);
  assert.ok(page.rows.every(row => row.supplier_abn === abn));
  assert.equal((await record(other.id)).querySelector('.state-contract-record dd a'), null);
  const tool = await contracts.handler(env, {jurisdiction:'act',record_type:'award',supplier:'ABN: 31-010-545-267'});
  assert.equal(tool.total, matches.filter(({row})=>row.jurisdiction==='ACT').length);
  const csv = await tableApi(new Request('https://opax.com.au/api/table/state-contracts?format=csv&q=ABN+31010545267'), env);
  assert.equal(Number(csv.headers.get('x-table-total')), matches.length);
  assert.doesNotMatch(await csv.text(), /act:other/);
});

test('a failed ABN check keeps the published number searchable without suggesting a supplier match', async t => {
  const failed = awards.find(({row}) => row.id === 'qld:0d1696af39b944955d1447f37fc5ae89805349c6');
  const short = awards.find(({row}) => row.id === 'act:pfs5-8d64:164');
  const missing = awards.find(({row}) => row.id === 'tas:14917');
  const local = await tableDatabase({memorySQL:true, datasets:{'state-contracts':[failed, short, missing]}});
  t.after(() => local.close());
  const env = {TABLE_DB:local.db, ASSETS:{fetch:async () => Response.json(receipt)}};
  const abnField = async ({row}) => {
    const url = new URL(STATE_CONTRACTS_PATH, 'https://opax.com.au');
    url.searchParams.set('record', row.id);
    const page = await stateContractsPage(url, env, (_title,_desc,body) => body);
    assert.equal(page.status, 200);
    const doc = new JSDOM(page.prerender).window.document;
    return [...doc.querySelectorAll('.state-contract-record dt')].find(dt => dt.textContent === 'Published ABN')?.nextElementSibling;
  };
  const invalid = await abnField(failed);
  assert.equal(invalid.querySelector('a'), null);
  assert.match(invalid.textContent, /^86087097717 .*checksum/);
  const incomplete = await abnField(short);
  assert.equal(incomplete.querySelector('a'), null);
  assert.match(incomplete.textContent, /^53858852 .*11 digits/);
  assert.equal(await abnField(missing), undefined);
  const result = await contracts.handler(env, {jurisdiction:'qld', supplier:'ABN 86087097717'});
  assert.deepEqual(result.rows.map(row => row.supplier_abn), ['86087097717']);
});

test('each additional jurisdiction is queryable and keeps its publisher and published value basis', async () => {
  const examples = [
    ['NSW', 'nsw:etendering:43902628-a10f-07da-1b0f26a184832ed9', 5700000000, 'data.open-contracting.org'],
    ['SA', 'sa:dit:2023-24:7', 404591459, 'data.sa.gov.au'],
    ['VIC', 'vic:vago:myki-ticketing', 1960000000, 'www.audit.vic.gov.au'],
    ['WA', 'wa:announcement:swan-ferry-terminals', 41000000, 'www.wa.gov.au'],
    ['NT', 'nt:tgen:owen-springs-katherine-batteries', null, 'territorygeneration.com.au'],
  ];
  const ids = new Set(examples.map(example => example[1]));
  const selected = awards.filter(({row}) => ids.has(row.id));
  const local = await tableDatabase({ memorySQL: true, datasets: { 'state-contracts': selected } });
  try {
    const env = {TABLE_DB: local.db, ASSETS: {fetch: async () => Response.json(receipt)}};
    for (const [jurisdiction, id, value, publisher] of examples) {
      assert.ok(contracts.inputSchema.properties.jurisdiction.enum.includes(jurisdiction.toLowerCase()));
      assert.ok(contracts.askInputSchema.properties.jurisdiction.enum.includes(jurisdiction.toLowerCase()));
      const output = await contracts.handler(env, {jurisdiction: jurisdiction.toLowerCase()});
      assert.equal(output.total, 1);
      assert.equal(output.rows[0].jurisdiction, jurisdiction);
      assert.equal(output.rows[0].amount_aud, value, id);
      assert.equal(new URL(output.citations[1].url).hostname, publisher);
      assert.ok(output.notes.includes(receipt.sources[jurisdiction].coverage));
    }
  } finally { await local.close(); }
});

test('contract dates follow the source collection, including different sources in the same jurisdiction', async t => {
  const examples = [
    ['vic:buying-for-victoria:231455','Contract start'], ['vic:vo:health-worker-training','Record date'],
    ['nsw:homes:villawood','Contract start'], ['nsw:etendering:', 'Notice date'],
    ['act:pfs5-8d64:1','Execution date'], ['tas:14909','Award date'], ['qld:', 'Award date'],
    ['wa:announcement:', 'Announcement date'], ['wa:tenders-wa:', 'Award date'],
    ['nt:tgen:', 'Announcement date'], ['nt:qtol:', 'Award date'], ['sa:dit:', null],
  ];
  const selected = examples.map(([prefix]) => awards.find(({row}) => row.id.startsWith(prefix)));
  assert.ok(selected.every(Boolean));
  const local = await tableDatabase({memorySQL:true,datasets:{'state-contracts':selected}});
  t.after(() => local.close());
  const env = {TABLE_DB:local.db, ASSETS:{fetch:async () => Response.json(receipt)}};
  const url = 'https://opax.com.au/api/table/state-contracts';
  const data = await (await tableApi(new Request(url), env)).json();
  for (const [i, [,basis]] of examples.entries()) {
    const row = data.rows.find(r => r.id === selected[i].row.id);
    assert.equal(row.date_basis, basis, row.id);
    assert.equal(row.award_date, selected[i].row.award_date, 'original sort key');
  }
  const csv = await (await tableApi(new Request(url+'?q=PrimeQuest&format=csv'),env)).text();
  assert.match(csv, /Record date.*Date basis/);
  assert.match(csv, /2028-12-01.*Contract start/);
});

test('a future start is labelled in the grid, phone row, contract record and share card', async t => {
  const id='vic:buying-for-victoria:231455';
  const local=await tableDatabase({memorySQL:true,datasets:{'state-contracts':awards.filter(({row})=>row.id===id)}});
  t.after(() => local.close());
  const env={TABLE_DB:local.db, ASSETS:{fetch:async () => Response.json(receipt)}};
  const page = q => stateContractsPage(new URL('https://opax.com.au/money/state-contracts'+q),env,(_t,desc,body)=>desc+body);
  const list=await page('?t.q=PrimeQuest');
  const doc=new JSDOM(list.prerender).window.document;
  for(const selector of ['tbody [data-label="Record date"]','tbody .dt-phone-meta']) {
    assert.match(doc.querySelector(selector).textContent, /Contract start\s*1 Dec 2028/);
  }
  const item=await page('?record='+encodeURIComponent(id));
  assert.match(item.description,/Contract start 1 Dec 2028/);
  assert.match(item.card.kicker,/Contract start 1 Dec 2028/);
  assert.equal(item.card.stat.label, 'Published total contract value');
});

test('annual disclosures keep their financial year without inventing an award date', async t => {
  const ids = ['sa:dit:2023-24:7', 'sa:dit:2021-22:70'];
  const selected = ids.map(id => awards.find(({row}) => row.id === id));
  const local = await tableDatabase({memorySQL:true, datasets:{'state-contracts':selected}});
  t.after(() => local.close());
  const env = {TABLE_DB:local.db, ASSETS:{fetch:async () => Response.json(receipt)}};
  const result = await contracts.handler(env, {jurisdiction:'sa'});
  assert.match(result.citations[2].text, /\$360,439,949\.10/);
  assert.match(result.notes.join(' '), /Actual payments can differ/);
  const list = await stateContractsPage(new URL(result.list), env, () => '');
  const doc = new JSDOM(list.prerender).window.document;
  const rows = doc.querySelectorAll('tbody tr');
  assert.equal(rows.length, 2);
  for (const [index, {row}] of selected.entries()) {
    const item = result.rows[index];
    assert.equal(item.financial_year, row.financial_year);
    assert.equal(item.award_date, null);
    assert.equal(item.record_date, null);
    assert.equal(item.date_basis, null);
    assert.equal(result.citations[index + 1].url, row.url);
    assert.ok(result.citations[index + 1].text.includes('Financial year ' + row.financial_year));
    assert.equal(rows[index].querySelector('[data-label="Financial year"]').textContent, row.financial_year);
    assert.ok(rows[index].querySelector('.dt-phone-meta').textContent.includes('FY ' + row.financial_year));
    const record = await stateContractsPage(new URL(item.full_record_url), env, (_title, desc, body) => desc + body);
    assert.ok(record.description.includes('FY ' + row.financial_year));
    assert.ok(record.card.kicker.includes('FY ' + row.financial_year));
  }
  assert.ok(doc.querySelector('button[data-sort="financial_year"]'));
  assert.ok(doc.querySelector('option[value="financial_year:desc"]'));
  assert.doesNotMatch(doc.querySelector('[data-contract-coverage="SA"]').textContent, /null|undefined|Record dates/);
  const latest = await contracts.handler(env, {jurisdiction:'sa', rank_by:'date'});
  assert.equal(new URL(latest.list).searchParams.get('t.sort'), 'financial_year:desc');
  assert.deepEqual(latest.rows.map(r => r.financial_year), ['2023-24','2021-22']);
  assert.match(latest.notes.join(' '), /sorted by financial year/i);
});

test('central register listings retain missing suppliers and archived NT details retain winning suppliers', async () => {
  const ids = new Set(['vic:buying-for-victoria:233407', 'wa:tenders-wa:143229', 'nt:qtol:25791']);
  const selected = awards.filter(({row}) => ids.has(row.id));
  assert.equal(selected.length, ids.size);
  const local = await tableDatabase({memorySQL:true, datasets:{'state-contracts':selected}});
  try {
    const env = {TABLE_DB:local.db, ASSETS:{fetch:async () => Response.json(receipt)}};
    const vic = await contracts.handler(env, {jurisdiction:'vic'});
    assert.equal(vic.rows[0].amount_aud, 145048.92);
    assert.equal(vic.rows[0].supplier, null);
    assert.equal(vic.rows[0].award_date, null);
    assert.equal(vic.rows[0].start_date, '2026-08-10');
    assert.equal(vic.rows[0].record_date, vic.rows[0].start_date);
    assert.equal(vic.rows[0].date_basis, 'Contract start');
    assert.match(vic.citations[1].text, /Contract start 10 Aug 2026/);
    assert.equal(vic.rows[0].reference, '26-27-0012');
    const wa = await contracts.handler(env, {jurisdiction:'wa'});
    assert.equal(wa.rows[0].amount_aud, 707396);
    assert.equal(wa.rows[0].supplier, null);
    assert.match(wa.citations[1].text, /disclosed/);
    assert.doesNotMatch(wa.citations[1].text, / with /);
    const nt = await contracts.handler(env, {jurisdiction:'nt'});
    assert.equal(nt.rows[0].supplier, 'Fred NT P/L');
    assert.equal(nt.rows[0].amount_aud, 2568375.69);
    assert.equal(nt.rows[0].award_date, '2026-04-30');
    assert.equal(nt.rows[0].date_basis, 'Award date');
    assert.equal(nt.rows[0].record_date, nt.rows[0].award_date);
    assert.equal(new URL(nt.rows[0].source_url).hostname, 'web.archive.org');
  } finally { await local.close(); }
});

test('record pages link archived details separately from the publisher and keep date-only captures unlinked', async t => {
  const ids = new Set(['vic:buying-for-victoria:195348', 'nt:qtol:26100', 'wa:tenders-wa:132484']);
  const selected = awards.filter(({row}) => ids.has(row.id));
  assert.equal(selected.length, ids.size);
  const local = await tableDatabase({memorySQL:true, datasets:{'state-contracts':selected}});
  t.after(() => local.close());
  const env = {TABLE_DB:local.db, ASSETS:{fetch:async () => Response.json(receipt)}};
  for (const {row} of selected) {
    const result = await contracts.handler(env, {jurisdiction:row.jurisdiction.toLowerCase(), query:row.contract_number});
    const item = result.rows[0];
    assert.equal(item.source_url, row.url);
    assert.equal(item.detail_captured, row.detail_captured);
    const page = await stateContractsPage(new URL(item.full_record_url), env, (_title, _desc, body) => body);
    const doc = new JSDOM(page.prerender).window.document;
    assert.equal(doc.querySelector('a.ui-button').href, row.url);
    const note = [...doc.querySelectorAll('p')].find(p => p.textContent.includes(shortDate(row.detail_captured)));
    assert.ok(note, row.id);
    if (row.jurisdiction === 'WA') {
      assert.equal(item.detail_url, undefined);
      assert.equal(note.querySelector('a'), null);
    } else {
      assert.equal(item.detail_url, row.detail_url);
      assert.equal(note.querySelector('a')?.href, row.detail_url);
    }
  }
});

test('jurisdiction links retain search, other filters and sorting but start on the first page', async () => {
  const rows = awards.filter(({row}) => ['tas:14917', 'tas:14918', 'act:pfs5-8d64:1277'].includes(row.id));
  const local = await tableDatabase({ memorySQL: true, datasets: { 'state-contracts': rows } });
  try {
    const env = {TABLE_DB: local.db, ASSETS: {fetch: async () => Response.json(receipt)}};
    const url = new URL(STATE_CONTRACTS_PATH, 'https://opax.com.au');
    url.search = new URLSearchParams({
      't.q':'health', 't.sort':'amount:desc', 't.f.amount':'{"min":1000}',
      't.f.jurisdiction':'["TAS"]', 't.page':'2', 't.pageSize':'1',
    });
    const page = await stateContractsPage(url, env, () => '');
    const dom = new JSDOM(page.prerender, {url});
    const doc = dom.window.document;
    assert.equal(page.noindex, true);
    assert.equal(doc.querySelector('details.ui-disclosure').open, false);
    assert.ok(doc.querySelector('summary').textContent.includes(shortDate(receipt.as_of)));
    assert.equal(doc.querySelectorAll('nav a').length, Object.keys(receipt.sources).length + 1);
    for (const source of Object.values(receipt.sources)) {
      assert.ok(doc.querySelector(`details.ui-disclosure a[href="${source.url}"]`));
    }
    const scope = code => doc.querySelector(`[data-contract-jurisdiction="${code}"]`);
    const coverage = doc.querySelector('[data-contract-coverage]:not([hidden])').textContent;
    assert.ok(coverage.includes(receipt.sources.TAS.coverage));
    assert.ok(coverage.includes(shortDate(receipt.sources.TAS.earliest) + ' to ' + shortDate(receipt.sources.TAS.latest)));
    assert.equal(doc.querySelector('.dt-guide strong').textContent,'2 contract records');
    const search = new dom.window.FormData(doc.querySelector('form[role=search]'));
    assert.equal(search.get('t.q'),'health');
    assert.equal(search.get('t.f.jurisdiction'),'["TAS"]');
    assert.equal(search.has('t.page'),false);
    assert.equal(scope('TAS').getAttribute('aria-current'), 'true');
    assert.equal(scope('TAS').textContent, 'TAS 2');
    assert.equal(scope('ACT').textContent, 'ACT 1');
    assert.equal(scope('ACT').hidden, false);
    assert.equal(scope('VIC').hidden, true);
    assert.equal(scope('').textContent, 'All 3');
    assert.equal(new URL(scope('').href).searchParams.has('t.f.jurisdiction'), false);
    assert.deepEqual(Object.fromEntries(new URL(scope('ACT').href).searchParams), {
      't.q':'health', 't.sort':'amount:desc', 't.f.amount':'{"min":1000}', 't.f.jurisdiction':'["ACT"]', 't.pageSize':'1',
    });
    const expected = rows.find(({row}) => row.id === 'tas:14917').row;
    assert.match(doc.querySelector('.dt-phone-meta').textContent, /Estimated total excluding the extension option/);
    const title = doc.querySelector('tbody [data-primary] .dt-value a');
    assert.equal(title.getAttribute('href'), '/money/state-contracts?record=tas%3A14917');
    assert.ok(title.closest('#contract-results'));
    const actions = doc.querySelectorAll('tbody .dt-actions a');
    assert.equal(actions[0].href, title.href);
    assert.equal(actions[1].href, expected.url);
    dom.window.close();
  } finally { await local.close(); }
});

test('a mounted search keeps the selected jurisdiction on zero hits and offers matches elsewhere', async () => {
  const rows = awards.filter(({row}) => ['tas:14917', 'act:pfs5-8d64:1'].includes(row.id));
  const local = await tableDatabase({ memorySQL: true, datasets: { 'state-contracts': rows } });
  try {
    const env = {TABLE_DB: local.db, ASSETS: {fetch: async () => Response.json(receipt)}};
    const url = new URL(STATE_CONTRACTS_PATH, 'https://opax.com.au');
    url.searchParams.set('t.f.jurisdiction', '["ACT"]');
    const page = await stateContractsPage(url, env, () => '');
    const dom = new JSDOM(page.prerender, {url});
    const {document} = dom.window;
    const host = document.querySelector('[data-state-contracts-table]');
    const requests = [];
    dom.window.fetch = async input => {
      requests.push(new URL(input));
      return tableApi(new Request(input), env);
    };
    const whenIdle = async () => {
      for (let i = 0; i < 100 && host.hasAttribute('aria-busy'); i++) await new Promise(done => setTimeout(done, 10));
      assert.equal(host.hasAttribute('aria-busy'), false);
    };
    const table = mountStateContracts(host);
    try {
      await whenIdle();
      const search = host.querySelector('[data-search]');
      search.value = 'perinatal';
      search.dispatchEvent(new dom.window.Event('input', {bubbles:true}));
      search.form.requestSubmit();
      await whenIdle();
      assert.equal(requests.length, 2);
      assert.match(host.querySelector('tbody').textContent, /No results/);
      assert.equal(document.querySelector('nav [aria-current=true]:not([hidden])').textContent, 'ACT 0');
      assert.equal(new URL(dom.window.location.href).searchParams.get('t.f.jurisdiction'), '["ACT"]');
      const tas = document.querySelector('[data-contract-jurisdiction=TAS]');
      assert.equal(document.querySelector('[data-contract-coverage]:not([hidden])').dataset.contractCoverage,'ACT');
      assert.equal(host.querySelector('.dt-guide strong').textContent,'0 contract records');
      assert.equal(tas.textContent, 'TAS 1');
      const next = await stateContractsPage(new URL(tas.href), env, () => '');
      assert.match(next.prerender, /Digital Perinatal Mental Health Screening/);
      assert.doesNotMatch(next.prerender, /Axiom Associates/);
      host.querySelector('[data-clear]').click();
      await whenIdle();
      assert.equal(document.querySelector('nav [aria-current=true]').textContent, 'All 2');
      assert.equal(document.querySelector('[data-contract-coverage]:not([hidden])').dataset.contractCoverage,'');
      assert.equal(new URL(tas.href).searchParams.has('t.q'), false);
    } finally { table.destroy(); dom.window.close(); }
  } finally { await local.close(); }
});

test('contract results restore the local table state without sharing searches on record links', () => {
  const origin = 'https://opax.com.au';
  const list = origin + STATE_CONTRACTS_PATH;
  const query = {
    't.q':'Launceston General Hospital', 't.f.jurisdiction':'["TAS"]', 't.sort':'amount:desc',
    't.f.amount':'{"min":1000}', 't.page':'2', 't.pageSize':'25',
  };
  const referrer = list + '?' + new URLSearchParams({...query, utm_source:'discard', 't.f.unknown':'["discard"]'}) + '#other';
  const target = new URL(contractResultsHref(referrer, origin), origin);
  assert.equal(target.origin + target.pathname, list);
  assert.deepEqual(Object.fromEntries(target.searchParams), query);
  assert.equal(target.hash, '#contract-results');
  for (const value of ['', 'invalid', 'https://elsewhere.example/money/state-contracts?t.q=x',
    origin+'/money/contracts?t.q=x', list+'?record=tas:14893&t.q=x', list+'?t.q=x&t.q=y',
    list+'?t.q='+'x'.repeat(9000), list+'?return=https://elsewhere.example', list+'?t.f.unknown=["x"]']) {
    assert.equal(contractResultsHref(value, origin), null, value.slice(0,80));
  }
});

test('a search or table link opens exactly its cited contract, never a similarly numbered notice', async t => {
  const { workerFetch } = await import('./helpers/worker-fetch.mjs');
  const { stateContractHref } = await import('../public/state-contracts-table.js');
  const picked = awards.filter(({row}) => ['tas:14917', 'act:pfs5-8d64:22', 'nt:tgen:channel-island-battery'].includes(row.id));
  const tas = picked.find(({row}) => row.id === 'tas:14917').row;
  const duplicate = {...tas,id:'tas:duplicate',title:'Other notice',amount:0,supplier:'One & Two <Example>'};
  const local = await tableDatabase({memorySQL:true,datasets:{'state-contracts':[...picked,{row:duplicate}]}});
  t.after(() => local.close());
  const get = path => workerFetch(path,{TABLE_DB:local.db});
  const path = stateContractHref(tas.id);
  const res = await get(path + '&t.q=unrelated');
  assert.equal(res.status,200);
  const doc = new JSDOM(await res.text(), {url:'https://opax.com.au'+path}).window.document;
  assert.equal(doc.querySelector('link[rel=canonical]').href,'https://opax.com.au'+path);
  assert.equal(doc.querySelector('main h1').textContent,tas.title);
  const record = doc.querySelector('.state-contract-record');
  assert.match(record.textContent,/\$251,368\.00 Estimated total excluding the extension option/);
  assert.match(record.textContent,/Diginostic/);
  assert.equal(record.querySelector('a.ui-button').href,tas.url);
  assert.ok(record.querySelector('a[data-contract-results][hidden]:not([href])'));
  assert.ok(doc.querySelector('script[src^="/state-contracts-table.js"]'));
  assert.equal(new URL(record.querySelector('.record-core-pages a:last-child').href).searchParams.get('t.f.jurisdiction'),'["TAS"]');
  assert.ok(record.textContent.includes(receipt.sources.TAS.coverage));
  assert.equal(doc.querySelector('[data-state-contracts-table]'),null);
  const zero = await (await get(stateContractHref(duplicate.id))).text();
  assert.match(zero,/\$0\.00/);
  assert.match(zero,/One &amp; Two &lt;Example&gt;/);
  for(const {row} of picked.filter(({row})=>row.amount==null)){
    const html = await (await get(stateContractHref(row.id))).text();
    assert.match(html,/<strong>Not recorded<\/strong>/);
    assert.doesNotMatch(html,/\$0\.00/);
    assert.ok(html.includes(row.value_basis));
  }
  for (const bad of [path+'&record=tas:duplicate',stateContractHref('tas:404'),stateContractHref(''),stateContractHref('unknown')]) {
    const missing = await get(bad);
    assert.equal(missing.status,404,bad);
    assert.match(await missing.text(), /data-contract-results/);
  }
  assert.equal((await workerFetch(path,{TABLE_DB:{prepare:()=>({bind:()=>({first:async()=>{throw Error('unavailable')}})})}})).status,503);
});

test('reviewed large award cards match the promoted contract value, party, date and original notice', async()=>{
  const {awards:chosen} = JSON.parse(await readFile(new URL('../public/social/contracts.json',import.meta.url)));
  assert.ok(chosen.length>0);
  for (const a of chosen) {
    const row = awards.find(({row})=>row.id===a.id)?.row;
    assert.ok(row,a.id);
    for (const k of ['id','jurisdiction','agency','supplier','amount','value_basis','award_date','title','procurement_method','url'])
      assert.equal(a[k],row[k],a.id+' '+k);
    assert.equal(a.reference,row.contract_number);
  }
});

test('V/Line disclosure 802007 retains the unregistered supplier, ABN and term through D1, CSV, the site and Ask', async t => {
  const id = 'vic:buying-for-victoria:233510';
  const selected = awards.filter(({row}) => row.id === id);
  assert.equal(selected.length, 1);
  const local = await tableDatabase({memorySQL:true, datasets:{'state-contracts':selected}});
  t.after(() => local.close());
  const env = {TABLE_DB:local.db, ASSETS:{fetch:async () => Response.json(receipt)}};
  const endpoint = 'https://opax.com.au/api/table/state-contracts';
  for (const q of ['802007', 'Devotion Digital', 'ABN 15 137 478 730']) {
    const {rows, total} = await (await tableApi(new Request(endpoint + '?' + new URLSearchParams({q})), env)).json();
    assert.equal(total, 1);
    const row = rows[0];
    assert.equal(row.amount, 137500);
    assert.equal(row.supplier, 'Devotion Digital Pty Ltd');
    assert.equal(row.supplier_abn, '15137478730');
    assert.equal(row.start_date, '2026-09-01');
    assert.equal(row.end_date, '2026-12-20');
  }
  const csv = await (await tableApi(new Request(endpoint + '?format=csv&q=802007'), env)).text();
  assert.match(csv, /Contract start.*End date/);
  assert.match(csv, /Devotion Digital Pty Ltd.*2026-09-01.*2026-12-20/);
  const block = (_title, intro, body) => intro + body;
  const list = await stateContractsPage(new URL('https://opax.com.au/money/state-contracts?t.q=802007'), env, block);
  const doc = new JSDOM(list.prerender).window.document;
  assert.match(doc.querySelector('tbody [data-label="End date"]').textContent, /20 Dec 2026/);
  assert.match(doc.querySelector('tbody .dt-phone-meta').textContent, /End date\s+20 Dec 2026/);
  const tool = await contracts.handler(env, {jurisdiction:'vic', query:'802007'});
  assert.equal(tool.rows[0].award_date, null);
  assert.equal(tool.rows[0].supplier_abn, '15137478730');
  assert.equal(tool.rows[0].end_date, '2026-12-20');
  assert.equal(tool.rows[0].published_status, 'Expired');
  assert.equal(tool.rows[0].price_type, 'Fixed');
  assert.equal(tool.rows[0].unspsc, 'Web page creation and editing software');
  assert.match(tool.citations[1].text, /Contract start 1 Sep 2026, End date 20 Dec 2026/);
  const page = await stateContractsPage(new URL(tool.rows[0].full_record_url), env, block);
  assert.match(page.prerender, /Devotion Digital Pty Ltd/);
  assert.match(page.prerender, /15 137 478 730/);
  assert.match(page.prerender, /Contract start 1 Sep 2026/);
  assert.match(page.prerender, /End date<\/dt><dd>20 Dec 2026/);
});
