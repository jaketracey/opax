import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import {panelNotice, panelProfile} from '../public/contract-panels.js';
import {tableApi} from '../src/table-api.ts';
import {contractsTableConfig, contractRows} from '../public/contracts-table.js';
import {toCSV} from '../public/datatable.js';
import {tableDatabase} from './table-d1-harness.mjs';
import {workerFetch} from './helpers/worker-fetch.mjs';

const asset = path => JSON.parse(readFileSync(new URL('../public' + path, import.meta.url)));
const buyer = asset('/agencies/a-f482bfad86ca42f448da.json');
const notices = ['CN4288213', 'CN3362717'];
const name = 'Air Travel Panel Providers';
const contracts = buyer.contracts.map(c => {
  const profile = asset('/suppliers/' + c.supplier_id.slice(2,4) + '.json').profiles[c.supplier_id];
  const source = profile.contracts.find(row => row.id === c.id);
  return {row:{...c, agency:buyer.name, description:source.description, title:source.description}, source};
});
const suppliers = buyer.suppliers.map(row => ({row}));
const local = await tableDatabase({memorySQL:true, datasets:{contracts, suppliers}});
test.after(() => local.close());
const env = {TABLE_DB:local.db, asset};
const query = path => tableApi(new Request('https://opax.test/api/table/' + path), env);
const documentFor = async path => new JSDOM(await (await workerFetch(path, {TABLE_DB:local.db})).text()).window.document;

test('the reported panel and value basis travel with the contract, supplier profile and CSV', async () => {
  for (const id of notices) {
    const {source, row} = contracts.find(c=>c.row.id===id);
    assert.equal(source.reported_supplier, name);
    assert.match(source.description, /estimated contract value has been reported in full on behalf of agencies/);
    assert.match(source.description, /providers outside the Panel/);
    const {rows:[result]} = await (await query('contracts?q=' + id)).json();
    assert.equal(result.supplier, name);
    assert.equal(result.supplier_id, row.supplier_id);
    assert.equal(result.amount, source.amount);
    assert.equal(result.url, source.url);
    assert.match(result.value_basis, /panel estimate/i);
    const csv = await (await query('contracts?format=csv&q=' + id)).text();
    assert.ok(csv.includes(result.value_basis));
    const supplier = await (await query('suppliers?format=csv&q=' + row.supplier_id)).text();
    assert.ok(supplier.includes(result.value_basis));
    const records = contractRows([{...source,supplier_id:row.supplier_id}]);
    assert.ok(toCSV(records, contractsTableConfig({supplierId:row.supplier_id,rows:records})).includes(result.value_basis));
  }
  const ordinary = await (await query('contracts?q=CN4274086')).json();
  assert.equal(ordinary.rows[0].supplier, 'Shell Energy Retail Pty Ltd');
  assert.equal(ordinary.rows[0].value_basis, undefined);
});

test('agency, directory, supplier and notice HTML distinguish panel values from the profile identity', async () => {
  const agency = await documentFor('/subject/agency/' + buyer.id);
  for (const id of notices) {
    const {row,source} = contracts.find(c=>c.row.id===id);
    const href = '/subject/supplier/' + row.supplier_id;
    const doc = await documentFor(href + '?t.q=' + id);
    const description = doc.querySelector('meta[name=description]').content;
    assert.match(description,/panel estimate/i);
    assert.doesNotMatch(description,/BRITISH AIRWAYS PLC worth/);
    const notice = doc.querySelector('[data-contract-notice]');
    assert.ok(notice.textContent.includes(name));
    assert.equal(notice.querySelector('a').href, source.url);
    assert.match(notice.textContent,/individual airline/);
    for (const table of ['agency-contracts','agency-suppliers']) {
      const link = agency.querySelector('#' + table + ' a[href="' + href + '"]');
      assert.match(link.textContent,/Air Travel Panel Providers.*panel estimate/i);
      assert.ok(link.textContent.includes(id));
    }
  }
  const directory = await documentFor('/subject/supplier?t.q=British+Airways');
  const row = directory.querySelector('#suppliers-table tbody tr').textContent;
  assert.match(row,/BRITISH AIRWAYS PLC/i);
  assert.match(row,/panel estimate/i);
  assert.match(row,/CN4288213/);
});

test('contract tool attributes the full estimate to the panel on all lookup paths', async () => {
  const compiled = await build({stdin:{contents:"export {tool} from './src/tools/contracts'", resolveDir:new URL('../',import.meta.url).pathname},bundle:true,write:false,platform:'node',format:'esm'});
  const {tool} = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'));
  const args = [{query:'CN4288213'}, {supplier:'BRITISH AIRWAYS PLC'}, {supplier:'BRITISH AIRWAYS PLC',group_by:'agency'},
    {agency:buyer.name}, {view:'analysis',query:'air travel services'}];
  for (const arg of args) {
    const result = await tool.handler(env,arg);
    const row = result.rows.find(r => (r.amount_aud ?? r.total_aud)===3000000000);
    assert.equal(row?.supplier, name, JSON.stringify(arg));
    assert.match(row.value_basis,/panel estimate/i);
    const source = result.citations.find(c => c.value===3000000000);
    assert.match(source?.text,/panel estimate/i);
    assert.doesNotMatch(JSON.stringify(result.citations),/BRITISH AIRWAYS PLC/);
  }
});

test('the panel label cannot follow a different supplier, revision or mixed total', async () => {
  const {row,source} = contracts.find(c=>c.row.id==='CN4288213');
  const profile = buyer.suppliers.find(s=>s.id===row.supplier_id);
  assert.equal(panelNotice(source)?.name, source.reported_supplier);
  assert.equal(panelProfile(profile)?.id, row.id);
  for (const changed of [{agency:'Another agency'}, {amount:row.amount + 1}, {id:row.id + '-A1'},
    {supplier_id:'s-aaaaaaaaaaaaaaaaaaaa'}, {reported_supplier:'A different supplier'}]) {
    assert.equal(panelNotice({...row, ...changed}), undefined);
  }
  assert.equal(panelProfile({...profile,count:2}), undefined);
  assert.equal(panelProfile({...profile,total:profile.total + 1}), undefined);
  assert.equal(panelProfile({...profile,contracts:[{...source,id:'CN123'}]}), undefined);
  for (const key of ['contracts','suppliers']) {
    for (const params of ['sort=value_basis:asc', 'f.value_basis=["test"]']) {
      assert.equal((await query(key + '?' + params)).status, 400);
    }
  }
});
