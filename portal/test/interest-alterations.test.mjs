import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {runInNewContext} from 'node:vm';
import {build} from 'esbuild';
import {interestTableData,interestTableConfig,registerTableHTML,hydrateRegisterTables} from '../public/register-tables.js';
import {toCSV,applyQuery} from '../public/datatable.js';

const compiled=await build({stdin:{contents:"export {interestRegisterResponse} from './src/interest-register'; export {renderPersonAnswer} from './src/seo-content';",resolveDir:new URL('../',import.meta.url).pathname},bundle:true,write:false,format:'esm',platform:'node'});
const api=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const bowen=JSON.parse(await readFile(new URL('../public/interests/10060.json',import.meta.url),'utf8'));
const entries=Object.values(bowen.buckets).flatMap(b=>b.items).filter(i=>/local café|part time Electorate Officer/.test(i.description));
const fixture={...bowen,buckets:{other:{count:entries.length,items:entries}},total:entries.length};

test('the published Bowen rows retain the dependent holder, deletion and addition without rewriting source text, dates or page links',()=>{
 assert.equal(entries.length,2);
 const original=structuredClone(fixture),{rows}=interestTableData(fixture);
 for(const [i,row] of rows.entries()){
  assert.equal(row.holder,entries[i].holder);assert.equal(row.kind,entries[i].kind);
  assert.equal(row.holder_label,'Dependent child');assert.equal(row.entry_type,entries[i].kind==='deletion'?'Deletion':'Addition');
  assert.equal(row.item,entries[i].description);assert.equal(row.date,'2026-02-18');assert.equal(row.source,fixture.source_url+'#page='+entries[i].page);
 }
 assert.deepEqual(fixture,original);
 const config=interestTableConfig(rows),csv=toCSV(rows,config),html=registerTableHTML(config);
 assert.equal(config.id,'interests-table');assert.equal(config.urlKey,'interests');
 assert.match(csv,/Holder/);assert.match(csv,/Entry type/);assert.match(csv,/Dependent child/);assert.match(csv,/Deletion/);assert.match(csv,/Addition/);
 assert.match(html,/data-label="Holder"/);assert.match(html,/data-label="Entry type"/);assert.match(html,/Deletion/);
 assert.equal(applyQuery(rows,config,{filters:{entry_type:['Deletion']}}).total,1);
});

test('missing and legacy placeholder holders are absent; stated holders and entry types stay distinct',()=>{
 const items=[
  {description:'Statement row',holder:'self',kind:'statement'},
  {description:'Partner row',holder:'spouse',kind:'addition'},
  {description:'Legacy placeholder row',holder:'unspecified',kind:'deletion'},
  {description:'Legacy row'},
  {description:'Unknown row',holder:'<unknown-holder>',kind:'<unknown-kind>'},
  {description:'Correction: this was on 04/07/26, not 14/07/2026.',holder:'self',kind:'addition'},
 ];
 const {rows}=interestTableData({source_url:'https://fixture.test/statement',as_at:'2026-09-15',buckets:{other:{items}}});
 assert.deepEqual(rows.map(r=>r.holder_label),['Self','Spouse or partner','Not stated','Not stated','<unknown-holder>','Self']);
 assert.equal(rows[2].holder,null);assert.equal(rows[3].holder,null);
 assert.deepEqual(rows.map(r=>r.entry_type),['Statement','Addition','Deletion','Not recorded','<unknown-kind>','Addition']);
 assert.equal(rows[4].holder,items[4].holder);assert.equal(rows[4].kind,items[4].kind);
 assert.equal(rows[5].item,items[5].description);assert.equal(rows[5].date,'2026-09-15');
 const html=registerTableHTML(interestTableConfig(rows));
 assert.ok(!html.includes('<unknown-holder>'));assert.ok(!html.includes('<unknown-kind>'));
 assert.ok(html.includes('&lt;unknown-holder&gt;'));
});

test('Worker register JSON and server-rendered tables show a null holder as Not stated',async()=>{
 const register={name:'Alex Example',source_url:'https://fixture.test/register.pdf',as_at:'2026-10-13',total:1,
  buckets:{gifts:{count:1,items:[{holder:null,description:'Example conference hospitality',kind:'addition',date:'2026-10-12',page:2}]}}};
 const response=await api.interestRegisterResponse(new Request('https://fixture.test/api/register/interests?pid=12345'),{fetch:async()=>Response.json(register)});
 assert.equal(response.status,200);
 const {rows}=await response.json();
 assert.equal(rows.length,1);assert.equal(rows[0].holder,null);assert.equal(rows[0].holder_label,'Not stated');
 assert.equal(rows[0].item,register.buckets.gifts.items[0].description);
 assert.equal(rows[0].source,register.source_url+'#page=2');
 const person={name:register.name,pid:'12345',states:['nsw'],chambers:['representatives']};
 const read=async path=>path==='/interests/12345.json'?register:path==='/interests/index.json'?{people:{'12345':{}},_by_name:{}}:null;
 const rendered=await api.renderPersonAnswer(person,read,new Map());
 const dom=new JSDOM(rendered.html);
 try{
  const table=dom.window.document.querySelector('#ssr-interests-table');
  assert.ok(table);assert.match(table.textContent,/Not stated/);
  assert.doesNotMatch(table.textContent,/unspecified|\bnull\b/i);
  assert.ok(table.querySelector('a[href="https://fixture.test/register.pdf#page=2"]'));
 }finally{dom.window.close();}
});

test('the recorded King correction retains its addition classification and notification date',async()=>{
 const register=JSON.parse(await readFile(new URL('../public/interests/10884.json',import.meta.url),'utf8'));
 const item=register.buckets.travel.items.find(i=>i.description.includes('Correction to a 7th of August'));
 assert.ok(item);assert.equal(item.kind,'addition');
 const {rows:[row]}=interestTableData({...register,buckets:{travel:{items:[item]}}});
 assert.equal(row.entry_type,'Addition');assert.equal(row.holder_label,'Self');
 assert.equal(row.item,item.description);assert.equal(row.date,item.date);
 assert.equal(row.source,register.source_url+'#page=33');
 // This rendering fix does not infer an event date, repair parser boundaries,
 // or invent a "correction" kind from the description.
 assert.equal(row.kind,item.kind);
});

test('the JSON register endpoint, SSR and hydrated table preserve the same holder and entry-type labels',async()=>{
 const assets={fetch:async()=>Response.json(fixture)};
 const response=await api.interestRegisterResponse(new Request('https://fixture.test/api/register/interests?pid=10060'),assets);
 assert.equal(response.status,200);
 const {rows}=await response.json();assert.ok(rows.every(r=>r.holder_label==='Dependent child'));
 assert.deepEqual(rows.map(r=>r.entry_type),['Deletion','Addition']);
 const person={name:'Chris Bowen',pid:'10060',states:['nsw'],chambers:['representatives']};
 const interests={people:{'10060':{}},_by_name:{}};
 const read=async path=>path==='/interests/10060.json'?fixture:path==='/interests/index.json'?interests:null;
 const rendered=await api.renderPersonAnswer(person,read,new Map());
 assert.match(rendered.html,/Dependent child/);assert.match(rendered.html,/Deletion/);assert.match(rendered.html,/Addition/);
 assert.match(rendered.html,/do not establish current holdings/);
 const dom=new JSDOM(registerTableHTML(interestTableConfig(rows)),{url:'https://fixture.test/subject/person/chris-bowen'});
 const before=dom.window.document.querySelector('table').textContent;
 const oldObserver=globalThis.MutationObserver;globalThis.MutationObserver=dom.window.MutationObserver;
 try{
  hydrateRegisterTables(dom.window.document);
  await new Promise(setImmediate);
  const table=dom.window.document.querySelector('table');
  assert.equal(table.textContent,before);
  for(const entry of entries)assert.ok([...table.querySelectorAll('a')].some(a=>a.href===fixture.source_url+'#page='+entry.page));
 }finally{dom.window.document.body.replaceChildren();await new Promise(setImmediate);globalThis.MutationObserver=oldObserver;dom.window.close();}
});

test('reviewed provisional and roster keys reach the same held register and table', async () => {
 const {workerFetch}=await import('./helpers/worker-fetch.mjs');
 const keys=['aph_25813','11065'];
 const index=JSON.parse(await readFile(new URL('../public/interests/index.json',import.meta.url),'utf8'));
 const held=keys.filter(id=>Object.hasOwn(index.people,id));
 assert.equal(held.length,1);
 const original=await readFile(new URL('../public/interests/'+held[0]+'.json',import.meta.url),'utf8');
 const register=JSON.parse(original);
 assert.equal(register.source_url.split('/').pop(),'25813');
 const expected=interestTableData(register);
 for(const key of keys){
  const file=await workerFetch('/interests/'+key+'.json');
  assert.equal(file.status,200);
  assert.equal(await file.text(),original);
  const response=await workerFetch('/api/register/interests?pid='+key);
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),expected);
 }
});

test('only a missing reviewed key falls back, including after a register rekey', async () => {
 const {workerFetch}=await import('./helpers/worker-fetch.mjs');
 const paths=[];
 const assets={async fetch(request){
  const path=new URL(request.url).pathname;
  paths.push(path);
  if(path==='/interests/11065.json')return new Response(request.method==='HEAD'?null:JSON.stringify(fixture),{headers:{etag:'"held"', 'cache-control':'public, max-age=60'}});
  return new Response(null,{status:404});
 }};
 const direct=await workerFetch('/interests/aph_25813.json',{ASSETS:assets},{method:'HEAD'});
 assert.equal(direct.status,200);
 assert.equal(direct.body,null);
 assert.equal(direct.headers.get('etag'),'"held"');
 assert.equal(direct.headers.get('cache-control'),'public, max-age=60');
 assert.deepEqual(paths.splice(0),['/interests/aph_25813.json','/interests/11065.json']);
 const table=await workerFetch('/api/register/interests?pid=aph_25813',{ASSETS:assets});
 assert.equal(table.status,200);
 assert.deepEqual(await table.json(),interestTableData(fixture));
 assert.deepEqual(paths.splice(0),['/interests/aph_25813.json','/interests/11065.json']);
 for(const path of ['/interests/25813.json','/api/register/interests?pid=25813']){
  assert.equal((await workerFetch(path,{ASSETS:assets})).status,404);
  assert.deepEqual(paths.splice(0),['/interests/25813.json']);
 }
 const down={fetch:async request=>{paths.push(new URL(request.url).pathname);return new Response(null,{status:503})}};
 assert.equal((await workerFetch('/api/register/interests?pid=11065',{ASSETS:down})).status,503);
 assert.deepEqual(paths,['/interests/11065.json']);
});

test('a recent change identifies the listed holder without assigning missing holders to the member', async () => {
 const source=await readFile(new URL('../public/app.js',import.meta.url),'utf8');
 const render=runInNewContext(source.slice(source.indexOf('function declaredRowHTML('),source.indexOf('function weekStart('))+';declaredRowHTML',{
  DECLARED_BUCKET_LABELS:{gifts:'Gift'},safeUrl:url=>url,photoUrlFor:()=>null,subjectHash:()=>'',entityHrefAttr:()=>'',esc:String,fmtDate:String,declaredTieHTML:()=>'',
 });
 const change={name:'Alex Example',chamber:'house',bucket:'gifts',date:'2026-09-14',kind:'deletion',description:'Example event',page:3,url:'https://example.org/register.pdf#page=3',ocr:true};
 for (const [holder,label] of [['self','Holder listed as member'],['spouse','Holder listed as spouse or partner'],['children','Holder listed as dependent child'],['unspecified','Holder not stated'],[null,'Holder not stated'],[undefined,'Holder not stated']]) {
  const html=render({...change,holder},new Map());
  assert.ok(html.includes(label));
  assert.doesNotMatch(html,/unspecified|\bnull\b|undefined/);
  assert.match(html,/Deletion · Gift/);
  assert.match(html,/machine-read from a scan/);
  assert.ok(html.includes(change.description) && html.includes(change.url));
 }
});

test('interest previews distinguish register snapshots from notifications in the API, table and CSV',async()=>{
 const items=[
  {description:'Initial entry',kind:'statement'},
  {description:'Removed entry',kind:'deletion',date:'2026-09-14'},
  {description:'New entry',kind:'addition',date:'2026-09-15'},
  {description:'Undated entry',kind:'addition'},
 ];
 const register={source_url:'https://example.org/register',as_at:'2026-09-15',buckets:{other:{items}}};
 const response=await api.interestRegisterResponse(new Request('https://example.org/api/register/interests?pid=12345'),{fetch:async()=>Response.json(register)});
 const {rows}=await response.json();
 assert.deepEqual(rows.map(r=>r.date),['2026-09-15','2026-09-14','2026-09-15','2026-09-15']);
 assert.deepEqual(rows.map(r=>r.date_basis),['Register snapshot','Notification','Notification','Register snapshot']);
 const config=interestTableConfig(rows);
 for (const text of [toCSV(rows,config),registerTableHTML(config)]) {
  assert.match(text,/Date type/);
  assert.match(text,/Register snapshot/);
  assert.match(text,/Notification/);
 }
 const undated=interestTableData({...register,as_at:undefined}).rows[0];
 assert.equal(undated.date,null);
 assert.equal(undated.date_basis,null);
});
