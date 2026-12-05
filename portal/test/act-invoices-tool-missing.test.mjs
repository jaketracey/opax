import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {tableDatabase} from './table-d1-harness.mjs';
import {actRow,actMetadata} from './act-invoices-fixture.mjs';
import {tableApi} from '../src/table-api.ts';

const built=await build({stdin:{contents:"export {tool} from './src/tools/contracts';",resolveDir:new URL('../',import.meta.url).pathname},bundle:true,write:false,platform:'node',format:'esm'});
const {tool}=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));

// Real source rows include 58 missing payment amounts. Use synthetic suppliers
// to exercise the same table/API/Ask path without copying their identities.
const rows=[
 {...actRow(1),payment_amount:null,amount:null,payment_date:null,payment_day:null,month:null,financial_year:null},
 {...actRow(2),payment_amount:'0.00',amount:0},
 {...actRow(3),payment_amount:'1250.50',amount:1250.5},
];
const local=await tableDatabase({memorySQL:true,datasets:{'act-invoices':rows.map(row=>({row}))},metadata:{'act-invoices':actMetadata}});
test.after(()=>local.close());

test('missing ACT amounts stay missing in table rows and Ask citations; a genuine zero stays zero',async()=>{
 const env={TABLE_DB:local.db};
 const api=await tableApi(new Request('https://opax.test/api/table/act-invoices'),env);
 const data=await api.json();
 assert.equal(data.rows.find(row=>row.id===rows[0].id).amount,null);
 const result=await tool.handler(env,{jurisdiction:'act',rank_by:'date',limit:10});
 assert.equal(result.rows.length,3);
 const unknown=result.citations.find(c=>c.kind==='record'&&c.text.includes('an amount not published'));
 assert.ok(unknown);
 assert.equal(Object.hasOwn(unknown,'value'),false);
 assert.doesNotMatch(unknown.text,/\$0|\bnull\b/);
 assert.match(unknown.text,/a date not published/);
 assert.equal(result.rows.find(row=>row.paid===null).amount_aud,null);
 const zero=result.citations.find(c=>c.kind==='record'&&c.value===0);
 assert.ok(zero);
 assert.match(zero.text,/\$0 on/);
 const known=result.citations.find(c=>c.kind==='record'&&c.value===1250.5);
 assert.ok(known);
 assert.match(known.text,/\$1,251 on/);
});
