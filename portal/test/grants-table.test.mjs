import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {grantsTableConfig,grantsTableHTML,GRANTS_COVERAGE,mountGrantsTable} from '../public/grants-table.js';
import {tableRows} from '../../scripts/load_tables.mjs';
import {tableApi} from '../src/table-api.ts';
import {tableDatabase} from './table-d1-harness.mjs';
import {dataTableHTML,toCSV,mountDataTable} from '../public/datatable.js';
import {csvRecords,readServerCSV} from '../public/server-csv.js';
import {readFileSync} from 'node:fs';
import {tableHarness} from './datatable-harness.mjs';
const rows=[
 {id:'fixture-1',recipient:'EXAMPLE, ALEX',recipientKind:'person',recipientId:'name:fixture-1',recipientAvailable:1,jurisdiction:'federal',program:'Fixture facilities',agency:'Fixture services',amount:25000.75,start_date:'2026-08-19',electorate:'Fixture district',description:'42 Fixture Road'},
 {id:'fixture-2',recipient:'Fixture organisation',recipientKind:'company',recipientId:'name:fixture-2',recipientAvailable:0,jurisdiction:'federal',program:'Fixture research',agency:'Fixture services',amount:5000,start_date:'2025-01-01',electorate:'Fixture district',description:'87 Fixture Street'},
];
const config=grantsTableConfig();
test('grants retains all source recipients and links only to existing profiles',()=>{
 assert.deepEqual(config.columns.map(c=>c.key),['recipient','title','program','agency','jurisdiction','amount','year','start_date','electorate']);
 assert.deepEqual(config.defaultSort,{key:'amount',dir:'desc'});
 assert.deepEqual(grantsTableConfig(new URLSearchParams({jur:'qld'})).source.params,{'f.jurisdiction':'["qld"]'});
 assert.equal(Object.hasOwn(config,'privacy'),false);assert.equal(Object.hasOwn(config,'rowPrivacyCheck'),false);
 assert.ok(!GRANTS_COVERAGE.includes('Only organisations'));
 assert.equal(config.primaryLink(rows[0]),'/money/grants/federal/recipient/name%3Afixture-1');assert.equal(config.primaryLink(rows[1]),null);
 const html=dataTableHTML(config,{rows,total:2,page:1,pageSize:50});assert.ok(html.includes(rows[0].recipient));assert.ok(toCSV(rows,config).includes(rows[0].recipient));
});
test('federal records with the same recipient, title and value open distinct awards',()=>{
 const row={...rows[0],recipient:'Example Ltd',recipientKind:'company',recipientId:'abn:96010643909',title:'Community project'};
 const records=['GA123','GA124','GA123-A1'].map(id=>({...row,id}));
 const profile='/money/grants/federal/recipient/abn%3A96010643909';
 const dom=new JSDOM(grantsTableHTML({rows:records,total:3,page:1,pageSize:50}));
 const links=[...dom.window.document.querySelectorAll('[data-primary] .dt-value > a')];
 assert.deepEqual(links.map(a=>a.getAttribute('href')),records.map(r=>profile+'?award='+r.id));
 assert.deepEqual(links.map(a=>a.querySelector('.dt-link-caption').textContent),records.map(r=>'Award '+r.id));
 dom.window.close();
 for(const id of [undefined,'GA123-A','GA123&award=GA124','qld-123'])assert.equal(config.primaryLink({...row,id}),profile);
 assert.equal(config.primaryLink({...row,id:'GA123',jurisdiction:'qld'}),profile.replace('/federal/','/qld/'));
 assert.equal(config.primaryLink({...row,id:'GA123',recipientAvailable:0}),null);
 assert.equal(config.primaryLink({...row,id:'GA123',recipientId:'person:example'}),null);
});
test('exact federal award ID search separates amendments and respects filters, facets and CSV',async()=>{
 const awards=['GA123','GA123-A1','GA123-A10','GA1230'].map(id=>({...rows[0],id}));
 const decoy={...rows[1],id:'GA456',program:'GA123-A1 grant administration'};
 const local=await tableDatabase({datasets:{grants:[...awards,decoy].map(row=>({row}))}});
 try {
  const read=(q,params={})=>tableApi(new Request('https://local.invalid/api/table/grants?'+new URLSearchParams({q,...params})),{TABLE_DB:local.db});
  const page=async(...args)=>(await read(...args)).json();
  for(const q of ['gA123',' GA123-a1 ','ga123-A10']){
   const result=await page(q);
   assert.equal(result.total,1);
   assert.deepEqual(result.rows.map(r=>r.id),[q.trim().toUpperCase()]);
   assert.deepEqual(result.facets.program,[{value:'Fixture facilities',count:1}]);
  }
  assert.equal((await page('GA123-A2')).total,0);
  assert.equal((await page('GA123',{'f.jurisdiction':'["qld"]'})).total,0);
  assert.equal((await page('GA123',{'f.amount':'{"max":1}'})).total,0);
  assert.equal((await page('GA123-A1 grant')).rows[0].id,'GA456');
  assert.equal((await page('Fixture facilities')).total,4);
  const csv=await read('ga123-a1',{format:'csv'});
  assert.equal(csv.headers.get('x-table-exported'),'1');
  assert.match(csvRecords(await csv.text())[1],/^GA123-A1,/);
 } finally {await local.close();}
});
test('D1 grants keeps source rows, alternative facets, name search and CSV amounts',async()=>{
 const local=await tableDatabase({datasets:{grants:rows.map(row=>({row}))}});
 try{
  const api=params=>tableApi(new Request('https://local.invalid/api/table/grants?'+new URLSearchParams(params)),{TABLE_DB:local.db});
  const page=await (await api({'f.program':'["Fixture facilities"]'})).json();
  assert.equal(page.total,1);assert.equal(page.facets.program.length,2);
  assert.deepEqual((await (await api({'f.amount':'{"min":20000}'})).json()).facets.amount,{min:5000,max:25000.75});
  for(const q of ['EXAMPLE, ALEX','facilities'])assert.equal((await (await api({q})).json()).total,1);
  for(const q of ['42 Fixture Road','Fixture district','2026-08-19','25000'])assert.equal((await (await api({q})).json()).total,0);
  const csv=await (await api({format:'csv'})).text();assert.ok(csv.includes(rows[0].recipient));assert.ok(csv.includes('25000.75'));
  const result=await readServerCSV('https://local.invalid/api/table/grants?format=csv',url=>tableApi(new Request(url),{TABLE_DB:local.db}));
  const lines=csvRecords(result.csv);
  assert.deepEqual(lines.slice(0,3),csvRecords(csv).slice(0,3));
  assert.equal(lines.length,4,'one scope note after the two records');
  assert.ok(lines[3].includes('# '+GRANTS_COVERAGE));
  assert.equal(result.headers.get('x-table-exported'),'2');
 }finally{await local.close();}
});
test('grants hydration uses one data request and no privacy POST',async()=>{
 const h=tableHarness('http://localhost/money/grants');let calls=0;
 h.win.fetch=async(input,options)=>{calls++;assert.equal(new URL(input).pathname,'/api/table/grants');assert.notEqual(options?.method,'POST');return Response.json({rows,total:2,page:1,pageSize:50,facets:{}});};
 const handle=mountDataTable(h.root,config);for(let i=0;i<10 && !h.html().includes('Showing 1–2 of 2');i++)await new Promise(setImmediate);
 assert.ok(h.html().includes(rows[0].recipient));assert.equal(calls,1);handle.destroy();
});
test('real grant exports keep exact source award counts without anonymous aggregates',async()=>{
 const loaded=await tableRows(new URL('../public/',import.meta.url).pathname,{moneyOnly:true});
 assert.ok(loaded.rows.grants.length>100000);assert.ok(loaded.rows.grants.every(({row})=>!row.aggregate && !String(row.id).startsWith('aggregate:')));
 assert.ok(loaded.rows.grants.map(({row})=>config.primaryLink(row)).filter(Boolean).length>0);
});

test('a grant search keeps filters when changing government and identifies the year and basis on each row',()=>{
 const url=new URL('https://opax.test/money/grants?jur=qld&t.q=services&t.page=2&t.sort=amount:asc');
 url.searchParams.set('t.f.amount','{"min":500}');
 const page={rows:[{...rows[0],jurisdiction:'qld',year:2024,title:'Transport & support'}],total:81,page:2,pageSize:50};
 const dom=new JSDOM(grantsTableHTML(page,url.searchParams,url),{url});
 const doc=dom.window.document;
 assert.equal(doc.querySelector('.dt-guide strong').textContent,'81 funding records');
 assert.equal(doc.querySelector('.dt-guide [aria-current=true]').textContent,'Queensland');
 const switches=[...doc.querySelectorAll('.dt-guide a')].map(a=>new URL(a.href));
 assert.equal(switches[0].searchParams.has('jur'),false);
 assert.deepEqual(Object.fromEntries(switches[1].searchParams),{jur:'federal','t.q':'services','t.sort':'amount:asc','t.f.amount':'{"min":500}'});
 const form=new dom.window.FormData(doc.querySelector('form[role=search]'));
 assert.equal(form.get('jur'),'qld');
 assert.equal(form.get('t.q'),'services');
 assert.equal(form.has('t.page'),false);
 assert.match(doc.querySelector('.dt-phone-meta').textContent,/Queensland spending.*2024–25.*Transport & support/);
 assert.equal(doc.querySelector('[data-label="Funding"]').textContent,'Queensland spending');
 assert.ok(toCSV(page.rows,config).includes('qld'));
 const federal={...rows[1],year:2023,title:'Community health',url:'https://www.grants.gov.au/Ga/Show/abc-def'};
 const html=grantsTableHTML({...page,rows:[federal],page:1,total:1});
 assert.match(html,/Federal commitment/);
 assert.match(html,/1<\/span> funding record<\/strong>/);
 const link=config.columns.find(c=>c.key==='title').href;
 assert.equal(link(federal),federal.url);
 assert.equal(link({...federal,url:'https://example.org/Ga/Show/abc-def'}),null);
});

test('grant coverage, publisher links and the SA archive survive a zero-result search',async()=>{
 const sources=['federal','qld'].map(jur=>JSON.parse(readFileSync(new URL(`../public/graph/grants.${jur}.json`,import.meta.url),'utf8')).meta.source_url);
 assert.match(GRANTS_COVERAGE,/selected recipients.*histories are incomplete/);
 const page={rows,total:2,page:1,pageSize:50,facets:{}};
 for (const jur of ['', 'federal', 'qld']) {
  const url=new URL('https://opax.test/money/grants');
  if(jur)url.searchParams.set('jur',jur);
  const html=grantsTableHTML(page,url.searchParams,url,true);
  const dom=new JSDOM(`<div id="prerender">${html}</div><div id="body"></div>`,{url});
  const doc=dom.window.document, body=doc.querySelector('#body');
  assert.match(doc.querySelector('#prerender summary').textContent,/Sources and CSV limits/);
  dom.window.fetch=async input=>Response.json(new URL(input).searchParams.has('q')?{...page,rows:[],total:0}:page);
  const handle=await mountGrantsTable(body,url.searchParams);
  try {
   await new Promise(setImmediate);
   const input=body.querySelector('[data-search]');
   input.value='Unavailable Example';
   input.dispatchEvent(new dom.window.Event('input',{bubbles:true}));
   input.form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
   for(let i=0;i<10&&!body.querySelector('.dt-empty');i++)await new Promise(setImmediate);
   const empty=body.querySelector('.dt-empty');
   assert.match(empty.textContent,/No results in this selection.*may still have received funding/);
   assert.deepEqual([...empty.querySelectorAll('a')].map(a=>a.href),jur?[sources[jur==='qld'?1:0]]:sources);
   assert.equal(body.querySelector('[data-export]').disabled,true);
   assert.match(body.querySelector('.ui-disclosure').textContent,/up to 50,000/);
   assert.ok(body.querySelector('a[href="/register/sa-grants"]'));
   assert.ok(body.querySelector('a[href="/stats#stats-sources-title"]'));
  } finally {handle.destroy();dom.window.close();}
 }
});

test('empty messages are text and only safe actions are offered',()=>{
 const unsafe={...config,searchGuide:{...config.searchGuide,empty:{message:'<img src=x>',links:[{label:'bad',href:'javascript:alert(1)'},{label:'<em>safe</em>',href:'/stats'}]}}};
 const empty=new JSDOM(dataTableHTML(unsafe,{rows:[],total:0,page:1,pageSize:50})).window.document.querySelector('.dt-empty');
 assert.equal(empty.querySelector('img,em'),null);
 assert.equal(empty.querySelectorAll('a').length,1);
 assert.equal(empty.querySelector('a').textContent,'<em>safe</em>');
});

test('Queensland organisation spending rows have distinct OPAX references and exact filtered CSV searches',async()=>{
 const profile='/money/grants/qld/recipient/abn%3A96010643909';
 const org={...rows[1],jurisdiction:'qld',recipientId:'abn:96010643909',recipientAvailable:1,recipientKind:'company',title:'Sports equipment',year:2022};
 assert.equal(config.caption,'Funding records');
 assert.equal(grantsTableConfig(new URLSearchParams({jur:'federal'})).caption,'Awards');
 assert.equal(grantsTableConfig(new URLSearchParams({jur:'qld'})).caption,'Queensland spending');
 assert.equal(config.columns.find(c=>c.key==='start_date').label,'Agreement start');
 const records=['qld-123','qld-1230'].map(id=>({...org,id}));
 const dom=new JSDOM(grantsTableHTML({rows:records,total:2,page:1,pageSize:50}));
 const links=[...dom.window.document.querySelectorAll('[data-primary] .dt-value > a')];
 assert.deepEqual(links.map(a=>a.getAttribute('href')),records.map(r=>profile+'?expenditure='+r.id));
 assert.deepEqual(links.map(a=>a.querySelector('.dt-link-caption').textContent),records.map(r=>'OPAX '+r.id));
 dom.window.close();
 for (const id of ['qld-123.5','qld-1&expenditure=qld-123','GA123']) assert.equal(config.primaryLink({...org,id}),profile);
 const individual={...records[0],id:'qld-124',recipientKind:'individual'};
 const withheld={...records[0],id:'qld-125',recipientABNType:'IND'};
 const missing={...records[0],id:'qld-126',recipientAvailable:0};
 assert.equal(config.primaryLink(individual),profile);
 assert.equal(config.primaryLink({...records[0],recipientABNType:'IND'}),profile);
 assert.equal(config.primaryLink({...records[0],recipientAvailable:0}),null);
 const decoy={...org,id:'qld-456',program:'qld-123 project'};
 const local=await tableDatabase({datasets:{grants:[...records,individual,withheld,missing,decoy].map(row=>({row}))}});
 try {
  const read=(q,params={})=>tableApi(new Request('https://local.invalid/api/table/grants?'+new URLSearchParams({q,...params})),{TABLE_DB:local.db});
  const page=async(...args)=>(await read(...args)).json();
  const result=await page(' QLD-123 ');
  assert.deepEqual(result.rows.map(r=>r.id),['qld-123']);
  assert.deepEqual(result.facets.program,[{value:org.program,count:1}]);
  assert.deepEqual((await page('OPAX qld-123')).rows.map(r=>r.id),['qld-123']);
  for (const id of ['qld-124','qld-125','qld-126','qld-12']) {
   const hidden=await page(id);
   assert.equal(hidden.total,0);
   assert.deepEqual(hidden.rows,[]);
   assert.deepEqual(hidden.facets.program,[]);
   assert.equal((await read(id,{format:'csv'})).headers.get('x-table-exported'),'0');
  }
  assert.equal((await page('qld-123',{'f.jurisdiction':'["federal"]'})).total,0);
  assert.equal((await page('qld-123',{'f.amount':'{"max":1}'})).total,0);
  assert.equal((await page('qld-123 project')).rows[0].id,decoy.id);
  const csv=await read('qLd-123',{format:'csv'});
  assert.equal(csv.headers.get('x-table-exported'),'1');
  assert.match(csvRecords(await csv.text())[1],/^qld-123,/);
 }finally {await local.close();}
});
