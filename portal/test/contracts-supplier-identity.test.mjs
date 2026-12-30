import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';
import {tableDatabase} from './table-d1-harness.mjs';

const bundle = await build({
  stdin: {contents:"export {tool} from './src/tools/contracts';", resolveDir:new URL('../', import.meta.url).pathname},
  bundle:true, write:false, platform:'node', format:'esm',
});
const {tool} = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));

const suppliers = [
  {id:'s-aaaaaaaaaaaaaaaaaaaa', name:'Example Systems Pty Ltd', abn:'51824753556', aliases:['Example Systems', 'First Example', 'FIRST EXAMPLE'], total:50, count:1},
  {id:'s-bbbbbbbbbbbbbbbbbbbb', name:'Example Transport', aliases:['EXAMPLE SYSTEMS', 's-aaaaaaaaaaaaaaaaaaaa'], total:200, count:1},
];
const asset = async path => {
  if (path === '/suppliers.json') return {suppliers};
  const supplier = suppliers.find(s => path === `/suppliers/${s.id.slice(2,4)}.json`);
  assert.ok(supplier);
  return {profiles:{[supplier.id]:{...supplier, agencies:[{name:'Example Agency', count:1, total:supplier.total}]}}};
};

test('a shared supplier spelling never attributes the first profile’s awards to the whole name', async () => {
  const calls = [];
  const env = {asset: async path => { calls.push(path); return asset(path); }};
  const result = await tool.handler(env, {supplier:'Example Systems', group_by:'agency', limit:1});
  assert.deepEqual(calls, ['/suppliers.json']);
  assert.deepEqual(result.rows, []);
  assert.ok(result.citations.every(c => c.value === undefined));
  assert.equal(result.match, 'ambiguous');
  assert.equal(result.candidate_count, 2);
  assert.deepEqual(result.candidates.map(c => c.supplier_id), suppliers.map(s => s.id));
  assert.equal(result.candidates[0].supplier, suppliers[0].name);
  assert.equal(result.candidates[0].supplier_abn, suppliers[0].abn);
  assert.deepEqual(Object.keys(result.candidates[1]).sort(), ['opax_url', 'supplier_id']);
  for (const candidate of result.candidates) {
    assert.equal(candidate.opax_url, 'https://opax.com.au/subject/supplier/' + candidate.supplier_id);
    const selected = await tool.handler(env, {supplier:candidate.supplier_id, group_by:'agency'});
    assert.equal(selected.rows[0].total_aud, suppliers.find(s => s.id === candidate.supplier_id).total);
  }
  const unique = await tool.handler(env, {supplier:'FIRST EXAMPLE', group_by:'agency'});
  assert.equal(unique.rows[0].total_aud, 50);
  const byName = await tool.handler(env, {supplier:suppliers[0].name, group_by:'agency'});
  assert.deepEqual(byName.rows, unique.rows);
  const unknown = await tool.handler(env, {supplier:'s-cccccccccccccccccccc'});
  assert.deepEqual(unknown.rows, []);
  assert.match(unknown.notes[0], /No supplier/);
});

test('partial supplier searches with several matches do not default to the largest supplier', async t => {
  const others = Array.from({length:10}, (_, i) => ({...suppliers[1], id:'s-' + String(i).padStart(20, '0'), name:'Example ' + i}));
  const local = await tableDatabase({memorySQL:true, datasets:{suppliers:[...suppliers, ...others].map(row => ({row}))}});
  t.after(() => local.close());
  const env = {asset, TABLE_DB:local.db};
  const result = await tool.handler(env, {supplier:'Example', group_by:'agency'});
  assert.equal(result.match, 'ambiguous');
  assert.equal(result.candidate_count, 12);
  assert.equal(result.candidates.length, 10);
  assert.deepEqual(result.rows, []);
  const unique = await tool.handler(env, {supplier:'Transport', group_by:'agency'});
  assert.equal(unique.rows[0].total_aud, 200);
});

test('a candidate’s individual classification overrides a company-like alias or label', async () => {
  const entries = [
    {...suppliers[0], identity:{kind:'individual'}},
    {...suppliers[1], aliases:[suppliers[0].name]},
  ];
  const env = {asset:async () => ({suppliers:entries})};
  const result = await tool.handler(env, {supplier:suppliers[0].name});
  assert.equal(result.candidate_count, 2);
  assert.deepEqual(Object.keys(result.candidates[0]).sort(), ['opax_url', 'supplier_id']);
});

test('buyer and topic filters retain supplier identity, even when another title mentions the supplier', async t => {
  const agency = 'Example Agency';
  const local = await tableDatabase({memorySQL:true, datasets:{
    suppliers:suppliers.map(row => ({row})),
    contracts:suppliers.map((s, i) => ({row:{
      id:'CN' + i, supplier_id:s.id, supplier:s.name, agency, amount:s.total,
      title:i ? 'Support for Example Systems Pty Ltd' : 'Support services',
    }})),
  }});
  t.after(() => local.close());
  const env = {TABLE_DB:local.db, asset:async path => path === '/agencies.json'
    ? {agencies:[{name:agency, count:2, total:250}]} : asset(path)};
  for (const filter of [{agency}, {query:'Support'}, {agency, query:'Support'}]) {
    const shared = await tool.handler(env, {...filter, supplier:'Example Systems'});
    assert.equal(shared.match, 'ambiguous');
    assert.deepEqual(shared.candidates.map(c => c.supplier_id), suppliers.map(s => s.id));
    assert.deepEqual(shared.rows, []);
    assert.deepEqual(shared.citations, []);
    for (const supplier of [suppliers[0].name, 'First Example', suppliers[0].id]) {
      const result = await tool.handler(env, {...filter, supplier});
      assert.equal(result.total, 1);
      assert.deepEqual(result.rows.map(r => r.reference), ['CN0']);
      assert.deepEqual(result.citations.map(c => c.value), [50]);
    }
  }
  const absent = await tool.handler(env, {supplier:'First Example', query:'CN1'});
  assert.equal(absent.total, 0);
  assert.deepEqual(absent.citations, []);
  const unknown = await tool.handler(env, {supplier:'Support', agency});
  assert.deepEqual(unknown.rows, []);
  assert.match(unknown.notes[0], /No supplier/);
});
