import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import {hydrateRegisterTables,stateBillsTableConfig} from '../public/register-tables.js';
import {applyQuery,toCSV} from '../public/datatable.js';
const bundled=await build({entryPoints:[new URL('../src/state-bills.ts',import.meta.url).pathname],bundle:true,platform:'browser',format:'esm',write:false});
const {stateBillsPage,clearedStateBills,stateBillsTableRows}=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));
const hubs=Object.fromEntries(['tas','act'].map(j=>[j,JSON.parse(readFileSync(new URL(`../../data/staged/bills-${j}/hub.json`,import.meta.url)))]));
const block=(title,text,links='')=>`<h1>${title}</h1><p>${text}</p>${links}`;
const render=(query='',read=async j=>hubs[j])=>stateBillsPage(new URL('https://opax.test/register/state-bills'+query),read,block);

test('reviewed state metadata renders with dates, source, snapshot and licence per bill',async()=>{
 const result=await render();assert.equal(result.status,200);assert.equal(result.noindex,false);
 assert.match(result.prerender,/446 registry entries/);const dom=new JSDOM(result.prerender);assert.equal(dom.window.document.querySelectorAll('[data-datatable] tbody tr').length,25);
 assert.equal(dom.window.document.querySelectorAll('.state-bill').length,0);
 assert.match(result.prerender,/ACT Legislative Assembly/);assert.match(result.prerender,/Parliament of Tasmania/);
 for(const row of dom.window.document.querySelectorAll('tbody tr'))assert.match(row.textContent,/ACT Legislative Assembly|Parliament of Tasmania/);
 assert.match(result.prerender,/SHA-256/);assert.match(result.prerender,/Copyright Parliament of Tasmania/);
 assert.match(result.prerender,/CC BY-NC-ND/);assert.match(result.prerender,/State bills/);
 assert.equal(clearedStateBills(hubs.tas).length,170);assert.equal(clearedStateBills(hubs.act).length,276);
});
test('shared table SSR retains jurisdiction/parliament bookmarks and pagination',async()=>{
 const result=await render('?jurisdiction=tas&parliament=52');assert.equal(result.status,200);
 assert.match(result.prerender,/90 matching entries/);const doc=new JSDOM(result.prerender).window.document;assert.equal(JSON.parse(doc.querySelector('[data-dt-page]').textContent).total,90);
 assert.ok([...doc.querySelectorAll('tbody tr')].every(row=>row.textContent.includes('Parliament of Tasmania')));
 assert.match((await render('?jurisdiction=act&parliament=11')).prerender,/94 matching entries/);
 assert.equal((await render('?page=2')).status,200);assert.equal((await render('?page=999')).status,404);
 assert.equal((await render('?jurisdiction=tas&jurisdiction=act')).status,400);
 assert.equal((await render('?parliament=no')).status,400);assert.equal((await render('?unknown=1')).status,400);
});
test('detail exposes original versions and source disagreements while held text never renders',async()=>{
 const b=hubs.act.bills.find(b=>b.title==='Statute Law Amendment Bill 2025');
 const mutated=structuredClone(hubs);mutated.act.bills.find(x=>x.key===b.key).body='HELD BILL BODY';
 mutated.act.bills.find(x=>x.key===b.key).sources[0].text='HELD EXPLANATORY BODY';
 const result=await render('?bill='+b.key,async j=>mutated[j]);assert.equal(result.status,200);
 assert.match(result.prerender,/sources disagree/);assert.match(result.prerender,/Source: ACT Legislative Assembly/);
 const tas=await render('?bill='+hubs.tas.bills[0].key);assert.match(tas.prerender,/Source: Parliament of Tasmania/);assert.match(result.prerender,/Published stages/);
 assert.match(result.prerender,/Versions and explanatory material/);assert.match(result.prerender,/Metadata sources/);
 assert.doesNotMatch(result.prerender,/HELD BILL BODY|HELD EXPLANATORY BODY/);
 assert.equal((await render('?bill=au-tas-missing')).status,404);
});
test('a new ACT bill links to its exact register entry even when the version index lags',async()=>{
 const path='?bill=au-act-11-deb25a8160dbb541';
 const result=await render(path);
 const doc=new JSDOM(result.prerender).window.document;
 assert.match(doc.querySelector('h1').textContent,/Tobacco and Other Smoking Products Amendment Bill 2026/);
 assert.equal(doc.querySelector('h2').textContent,'Bill status');
 assert.match(doc.querySelector('.state-bills-kicker').textContent,/Publisher bill ID db_75346/);
 for(const id of ['published-stages','bill-versions'])assert.equal(doc.querySelector(`a[href="#${id}"]`).textContent,doc.getElementById(id).textContent);
 assert.match(doc.body.textContent,/Status list dated 2026-12-11/);
 assert.match(doc.body.textContent,/No document links in the matched version index/);
 const link='View this bill on the ACT Legislation Register';
 assert.equal([...doc.querySelectorAll('a')].find(a=>a.textContent===link)?.href,'https://www.legislation.act.gov.au/b/db_75346');
 for(const url of ['https://www.legislation.act.gov.au/b/db_75347','https://example.com/b/db_75346',null]){
  const changed=structuredClone(hubs.act);
  changed.bills.find(b=>b.source_id==='db_75346').bill_url=url;
  const page=await render(path,async j=>j==='act'?changed:hubs.tas);
  assert.equal(page.status,200);
  assert.ok(!page.prerender.includes(link));
 }
});
test('serving boundary rejects licence changes, foreign sources, unsafe links and provisional sponsors',async()=>{
 for(const change of [b=>b.licence.text_allowed=true,b=>b.source_url='https://example.test/registry',b=>b.sources[0].url='javascript:alert(1)',b=>b.licence.policy_receipt.sha256='missing']){
  const h=structuredClone(hubs.tas);change(h.bills[0]);assert.equal(clearedStateBills(h).length,169);
 }
 const h=structuredClone(hubs.tas);h.bills[0].official={name:'Unmatched Official',href:'/subject/person/unmatched-official'};
 assert.equal(clearedStateBills(h)[0].official,null);
 assert.equal((await render('',async()=>{throw Error('unavailable')})).status,503);
 const one=await render('',async j=>{if(j==='act')throw Error('unavailable');return hubs[j]});
 assert.equal(one.status,200);assert.match(one.prerender,/Bills from one jurisdiction are not shown yet/);
});
test('Worker routes and asset-first exclusions carry the state register without production bindings',async()=>{
 const code=await build({entryPoints:[new URL('../src/index.ts',import.meta.url).pathname],bundle:true,platform:'browser',format:'esm',write:false,external:['node:*'],plugins:[{name:'omit-images',setup(b){b.onResolve({filter:/^\.\/og-render$/},()=>({path:'images',namespace:'state-bills-test'}));b.onLoad({filter:/.*/,namespace:'state-bills-test'},()=>({contents:'export const renderOgPng=async()=>null;export const renderOgJpeg=renderOgPng;export const renderStoryJpeg=renderOgPng;',loader:'js'}));}}]});
 const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(code.outputFiles[0].text).toString('base64'));let html='',head='',removed=false;
 globalThis.HTMLRewriter=class{handlers=[];on(s,h){this.handlers.push([s,h]);return this;}transform(response){for(const [s,h]of this.handlers){if(s==='main#main')h.element({setAttribute(){},setInnerContent(v){html=v;}});if(s==='head')h.element({append(v){head+=v;},prepend(v){head=v+head;}});if(s==='script[src]')h.element({getAttribute(){return '/app.js';},remove(){removed=true;}});}return response;}};
 const response=await worker.fetch(new Request('https://opax.com.au/register/state-bills'),{ASSETS:{async fetch(req){const p=new URL(req.url).pathname;const j=p==='/bills-tas/data.json'?'tas':p==='/bills-act/data.json'?'act':null;return new Response(j?JSON.stringify(hubs[j]):readFileSync(new URL('../public/index.html',import.meta.url),'utf8'));}}},{});
 assert.equal(response.status,200);assert.match(html,/446 registry entries/);assert.match(head,/state-bills.css/);assert.equal(removed,true);
 assert.match(readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8'),/"\/register\/state-bills", "\/register\/state-bills\/"/);
});


test('shared table search, filters, sort, hydration and CSV retain attribution and hold bodies',async()=>{
 const changed=structuredClone(hubs);changed.act.bills[0].body='HELD TABLE BODY';
 const bills=Object.values(changed).flatMap(clearedStateBills),rows=stateBillsTableRows(bills),config=stateBillsTableConfig(rows);
 const selected=applyQuery(rows,config,{q:'Appropriation',filters:{jurisdiction:['ACT'],parliament:['11']},sort:{key:'title',dir:'asc'},pageSize:1000});
 assert.ok(selected.total>0);assert.ok(selected.rows.every(r=>r.jurisdiction==='ACT' && r.parliament==='11'));
 assert.deepEqual(selected.rows.map(r=>r.title),selected.rows.map(r=>r.title).sort((a,b)=>a.localeCompare(b,'en-AU',{numeric:true,sensitivity:'base'})));
 const csv=toCSV(selected.rows,config);assert.match(csv,/ACT Legislative Assembly/);assert.match(csv,/CC BY-NC-ND/);assert.match(csv,/SHA-256/);assert.doesNotMatch(csv,/HELD TABLE BODY/);
 const result=await render('?stateBills.q=Appropriation&stateBills.f.jurisdiction=%5B%22ACT%22%5D&stateBills.sort=title:asc');
 assert.equal(result.status,200);assert.match(result.prerender,/data-export/);assert.match(result.prerender,/data-sort=/);assert.match(result.prerender,/data-facet=/);
 const dom=new JSDOM(result.prerender,{url:'https://opax.test/register/state-bills?jurisdiction=tas&parliament=52'}),doc=dom.window.document;
 const previous=globalThis.MutationObserver;globalThis.MutationObserver=dom.window.MutationObserver;
 try{
  hydrateRegisterTables(doc);await new Promise(setImmediate);
  assert.equal(JSON.parse(doc.querySelector('[data-dt-page]').textContent).total,90);
  const search=doc.querySelector('[data-search]');search.value='Appropriation';search.dispatchEvent(new dom.window.Event('input',{bubbles:true}));
  await new Promise(done=>setTimeout(done,450));const page=JSON.parse(doc.querySelector('[data-dt-page]').textContent);
  assert.ok(page.total>0 && page.total<90);assert.ok(page.rows.every(r=>r.title.includes('Appropriation')));
  assert.ok(doc.querySelector('tbody a[href*="bill=au-tas"]'));
  assert.ok([...doc.querySelectorAll('tbody a')].some(a=>a.textContent==='Parliament of Tasmania' && a.href.startsWith('https://www.parliament.tas.gov.au/')));
 }finally{doc.body.replaceChildren();await new Promise(setImmediate);globalThis.MutationObserver=previous;dom.window.close();}
 assert.equal((await render('?stateBills.q=a&stateBills.q=b')).status,400);
});

const legislationBundle=await build({entryPoints:[new URL('../src/tools/legislation.ts',import.meta.url).pathname],bundle:true,platform:'node',format:'esm',write:false});
const {tool:legislation}=await import('data:text/javascript;base64,'+Buffer.from(legislationBundle.outputFiles[0].text).toString('base64'));
const lookup=(args,data=hubs)=>legislation.handler({origin:'https://opax.test',asset:async path=>data[path.split('/')[1].slice(6)]},{kind:'state_bill',...args});

test('ACT bills without version links retain a verified route to the Assembly or register',async()=>{
 // Simulate a volume without the two nested headings. Their summary entries
 // use HTTP, so the independently available Assembly route must survive.
 const missing=structuredClone(hubs);
 for(const b of missing.act.bills.filter(b=>['db_68404','db_68300'].includes(b.source_id))){
  b.sources=[];
  b.version_index_missing=true;
  b.bill_url='http://www.legislation.act.gov.au/b/'+b.source_id;
 }
 for(const [key,id] of [['au-act-10-fd0ac0b9d8ab4bc6','db_68404'],['au-act-10-2756a1c8930d5db5','db_68300']]){
  const doc=new JSDOM((await render('?bill='+key,async j=>missing[j])).prerender).window.document;
  const summary='https://www.parliament.act.gov.au/parliamentary-business/in-the-chamber/previous-assemblies/tenth-assembly/summary_of_bills';
  assert.equal(doc.querySelector('#bill-versions ~ p a')?.href,summary);
  assert.ok(!doc.querySelector('a[href^="http:"]'));
  const result=await lookup({record_id:key},missing);
  assert.equal(result.rows[0].summary_url,summary);
  assert.equal(result.rows[0].bill_url,null);
  assert.equal(result.rows[0].version_index_missing,true);
  assert.equal(result.rows[0].source_id,id);
  assert.deepEqual(result.rows[0].documents,[]);
 }
 const act=await lookup({record_id:'au-act-11-deb25a8160dbb541'});
 assert.equal(act.rows[0].bill_url,'https://www.legislation.act.gov.au/b/db_75346');
 const changed=structuredClone(hubs);
 const b=changed.act.bills.find(b=>b.source_id==='db_75346');
 b.bill_url='https://www.legislation.act.gov.au/b/db_75347';
 b.metadata_receipts[0].source_url='https://example.org/summary_of_bills';
 const wrong=(await lookup({record_id:b.key},changed)).rows[0];
 assert.equal(wrong.bill_url,null);
 assert.equal(wrong.summary_url,null);
 assert.doesNotMatch((await render('?bill='+b.key,async j=>changed[j])).prerender,/example\.org|db_75347/);
});

test('ACT status evidence distinguishes the list heading from the later date of lapse',async()=>{
 const key='au-act-10-34c0773982fe17a3';
 const statusList='https://www.parliament.act.gov.au/__data/assets/word_doc/0013/2406100/Report-Bills-List-34.docx';
 for(const args of [{record_id:key},{query:'COAG Legislation Amendment Bill 2021',status:'lapsed'}]){
  const result=await lookup(args);
  assert.equal(result.rows[0].record_id,key);
  assert.equal(result.citations[0].url,statusList);
  assert.doesNotMatch(result.citations[0].text,/Mr Barr/);
  assert.match(result.citations.find(c=>c.text.includes('Mr Barr')).url,/tenth-assembly\/summary_of_bills$/);
  assert.match(result.citations[0].text,/status list dated 2024-10-18/i);
  const lapse=result.citations.filter(c=>/Lapsed on expiry of Assembly.*2024-10-19/.test(c.text));
  assert.equal(lapse.length,1);
  assert.match(lapse[0].url,/tenth-assembly\/bills_volume$/);
  assert.doesNotMatch(result.citations[0].text,/lapsed as at 2024-10-18/i);
 }
 const doc=new JSDOM((await render('?bill='+key)).prerender).window.document;
 assert.equal(doc.querySelector('.state-bills-status a')?.href,statusList);
});

test('large state bill details retain all stages and bounded link metadata without document bodies',async()=>{
 const changed=structuredClone(hubs);
 for(const key of ['au-act-10-ba638d78f551eba4','au-tas-2026-30']){
  const b=changed[key.split('-')[1]].bills.find(b=>b.key===key);
  // Keep exercising truncation with 34 links to this record, without
  // relying on the unrelated Building documents in the older snapshot.
  if(b.jurisdiction==='act')b.sources=Array.from({length:34},(_,i)=>({...b.sources[0],url:b.sources[0].url+'#part-'+i}));
  b.sources[0].text='HELD DOCUMENT BODY';
  b.events[0].body='HELD STAGE BODY';
  const result=await lookup({record_id:key},changed);
  assert.equal(result.rows.length,1,key);
  const row=result.rows[0];
  assert.equal(row.events_total,b.events.length);
  assert.equal(row.source_receipts[0].sha256,b.sha256);
  assert.deepEqual(row.events.map(e=>e.date),b.events.map(e=>e.date));
  assert.equal(row.documents_total,b.sources.length);
  assert.equal(row.documents_truncated,b.sources.length>20);
  assert.deepEqual(row.documents.map(d=>d.url),b.sources.slice(0,20).map(d=>d.url));
  assert.ok(Buffer.byteLength(JSON.stringify(result))<=13700);
  assert.doesNotMatch(JSON.stringify(result),/HELD .* BODY/);
 }
});

test('a size-limited state search includes citations only for the rows on this page',async()=>{
 const changed=structuredClone(hubs);
 for(const b of changed.act.bills)b.title=b.key+' '+'Long title '.repeat(40);
 const result=await lookup({jurisdiction:'act',limit:8},changed);
 assert.ok(result.rows.length>0 && result.rows.length<8);
 assert.equal(result.next_offset,result.rows.length);
 for(const citation of result.citations)assert.ok(result.rows.some(row=>citation.text.startsWith(row.record_id)));
});

test('ACT volume headings and duplicate material stay with their own publisher IDs',async()=>{
 const snapshot=JSON.stringify(hubs.act);
 const bills=clearedStateBills(hubs.act);
 assert.equal(bills.filter(b=>b.version_index_missing).length,24);
 assert.equal(new Set(bills.map(b=>b.source_id).filter(Boolean)).size,276);
 for(const [id,total] of [['db_68446',11],['db_68300',12],['db_68404',9],['db_73536',7],['db_74273',3],['db_66780',7],['db_74082',7]]){
  const b=bills.find(b=>b.source_id===id);
  const row=(await lookup({record_id:b.key})).rows[0];
  assert.equal(row.source_id,id);
  assert.equal(row.documents_total,total,id);
  assert.equal(row.documents.filter(d=>d.kind==='text').length,1,id);
  const doc=new JSDOM((await render('?bill='+b.key)).prerender).window.document;
  const links=[...doc.querySelectorAll('#bill-versions ~ ul a')].map(a=>a.href);
  assert.deepEqual(links,row.documents.map(d=>d.url));
  for(const d of b.sources){
   const match=d.url.match(/\/b\/(db_\d+)/);
   if(match)assert.equal(match[1],id);
   assert.ok(row.source_receipts.some(r=>r.sha256===d.sha256 && r.source_url===d.source_url));
  }
  assert.equal(stateBillsTableRows([b])[0].source_id,id);
 }
 assert.equal(JSON.stringify(hubs.act),snapshot,'a request must not change retained data');
});

test('Tasmanian reprint notes and fact sheets are explanatory, distinct from the two bill texts',async()=>{
 const row=(await lookup({record_id:'au-tas-2026-30'})).rows[0];
 assert.deepEqual(row.documents.filter(d=>d.kind==='text').map(d=>d.label),['Text of Bill as introduced','Reprint of Bill']);
 assert.equal(row.documents.filter(d=>d.kind==='explanatory' && d.label.includes('(Reprint')).length,2);
});

test('an explanatory link that repeats the bill text is identified without changing either original',async()=>{
 for(const [key,duplicate] of [['au-act-11-1affae84119d0055',true],['au-act-11-35262124ff303906',true],['au-act-11-9f5a2b6b226c7baa',false],['au-tas-2026-30',false]]){
  const bill=hubs[key.split('-')[1]].bills.find(b=>b.key===key);
  const doc=JSDOM.fragment((await render('?bill='+key)).prerender);
  const rows=[...doc.querySelectorAll('#bill-versions ~ ul > li')];
  assert.deepEqual(rows.map(li=>li.querySelector('a').href),bill.sources.map(s=>s.url));
  const repeated=rows.filter(li=>li.textContent.includes('same link'));
  assert.equal(repeated.length,duplicate?1:0);
  if(duplicate){
   assert.match(repeated[0].textContent,/Explanatory statement/);
   assert.equal(repeated[0].querySelector('a').href,bill.sources.find(s=>s.kind==='text').url);
  }
  assert.match(doc.querySelector('#bill-versions + p').textContent,/permission to republish/);
  assert.ok(doc.querySelector('a[href="'+bill.licence.policy_url+'"]'));
 }
});
