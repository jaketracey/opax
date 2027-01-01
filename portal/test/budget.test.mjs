import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {budgetPage,clearedAggregates} from '../src/budget.ts';
import {JSDOM} from 'jsdom';
import {toCSV} from '../public/datatable.js';
import {aggregateConfig} from '../public/budget-table.js';
const sha='a'.repeat(64),source='https://budget.gov.au/content/bp1/download/bp1_2026-27.pdf';
const rights={status:'open',name:'CC BY 4.0',url:'https://creativecommons.org/licenses/by/4.0/',exceptions:['Commonwealth Coat of Arms','third-party content','where otherwise stated']};
const document={id:'bp1',year:'2026-27',release:'2026-27',kind:'bp1',title:'Budget Paper 1: Budget Strategy and Outlook',url:source,format:'PDF',consolidated:true,status:'cleared',licence:rights,receipt:{sha256:sha,snapshot:'2026-10-13T00:00:00Z'}};
const row=(year,metric,value,status='estimate')=>({document_id:'bp1',release:'2026-27',release_year:'2026-27',fiscal_year:year,metric,value,unit:'AUD billion',status,vintage:'BP1',paper:document.title,table_id:'Table 3.1: Australian Government general government sector budget aggregates',pdf_page:91,source_url:source,snapshot:document.receipt.snapshot,sha256:sha,licence:'CC BY 4.0',licence_url:rights.url,publication_order:2026.5});
const fixture={schema:1,generated_at:document.receipt.snapshot,scope:'Budget fixture',releases:[{id:'2026-27',year:'2026-27',label:'Budget 2026–27',url:'https://budget.gov.au/'}],documents:[document],aggregates:[row('2026-27','receipts',798.1),row('2026-27','payments',829.6),row('2026-27','underlying_cash_balance',-31.5),row('2026-27','net_debt',616.6)],portfolio_indexes:[],unreleased:[{year:'2026-27',kind:'myefo',reason:'Not linked at this snapshot'}],measure_count:7,held_count:1,attribution:'Based on Commonwealth of Australia data. No Commonwealth endorsement.'};
const block=(heading,text)=>`<section id="prerender"><h1>${heading}</h1><p>${text}</p></section>`;
const read=async()=>structuredClone(fixture);

test('portfolio lists omit unlinked rows and the section when no links remain',async()=>{
 const h=structuredClone(fixture);
 h.portfolio_indexes=[{release:'2026-27',title:'Unlinked fixture portfolio',url:null},{release:'2026-27',title:'Unsafe fixture portfolio',url:'javascript:alert(1)'}];
 let p=await budgetPage(new URL('https://opax.com.au/budget'),async()=>h,block);
 let d=new JSDOM(p.prerender).window.document;
 assert.equal(d.querySelector('[aria-labelledby="budget-portfolios"]'),null);
 assert.doesNotMatch(p.prerender,/Unlinked fixture portfolio|Unsafe fixture portfolio|Publisher document link unavailable/);
 h.portfolio_indexes.push({release:'2026-27',title:'Linked fixture portfolio',url:'https://treasury.gov.au/treasury-portfolio-budget-papers'});
 p=await budgetPage(new URL('https://opax.com.au/budget'),async()=>h,block);
 d=new JSDOM(p.prerender).window.document;
 assert.equal(d.querySelectorAll('[aria-labelledby="budget-portfolios"] > ul > li').length,1);
 assert.equal(d.querySelector('[aria-labelledby="budget-portfolios"] a').textContent,'Linked fixture portfolio');
 assert.doesNotMatch(p.prerender,/Unlinked fixture portfolio|Unsafe fixture portfolio|Publisher document link unavailable/);
});

test('staged inventory renders no unlinked portfolio filler in any year',async()=>{
 const h=JSON.parse(readFileSync(new URL('../../data/staged/budget/hub.json',import.meta.url),'utf8'));
 for(const year of new Set(h.releases.map(r=>r.year))) {
  const p=await budgetPage(new URL('https://opax.com.au/budget?year='+year),async()=>h,block);
  const d=new JSDOM(p.prerender).window.document;
  assert.equal(p.status,200);
  assert.doesNotMatch(p.prerender,/Publisher document link unavailable/);
  const expected=h.portfolio_indexes.filter(r=>r.release.startsWith(year)&&typeof r.url==='string'&&/^https?:\/\//.test(r.url)).length;
  assert.equal(d.querySelectorAll('[aria-labelledby="budget-portfolios"] > ul > li').length,expected);
  assert.equal(Boolean(d.querySelector('[aria-labelledby="budget-portfolios"]')),expected>0);
 }
});

test('budget hub SSR has sourced figures, year list, chart table and shared DataTable',async()=>{
 const page=await budgetPage(new URL('https://opax.com.au/budget'),read,block);assert.equal(page.status,200);
 const doc=new JSDOM(page.prerender).window.document;
 assert.equal(doc.querySelector('h1').textContent,'Federal budget papers');assert.equal(doc.querySelectorAll('.budget-cards article').length,4);
 assert.equal(doc.querySelectorAll('.budget-chart tbody tr').length,1);assert.equal(doc.querySelector('[data-datatable]').dataset.datatable,'budget-aggregates');assert.equal(doc.querySelectorAll('[data-datatable] tbody tr').length,4);
 for(const card of doc.querySelectorAll('.budget-cards article')) {assert.equal(card.querySelector('a').getAttribute('href'),source+'#page=91');assert.match(card.textContent,/Table 3.1/);assert.match(card.textContent,/Snapshot 2026/);assert.match(card.textContent,/CC BY 4.0/);assert.match(card.textContent,/SHA-256 a{64}/);}
 assert.match(page.prerender,/Not reported/);assert.doesNotMatch(page.prerender,/\/subject\/person/);
});

test('serving boundary removes blocked, mismatched and malformed rows from HTML and hydration JSON',async()=>{
 const h=structuredClone(fixture);h.documents.push({...document,id:'blocked',licence:{...rights,status:'blocked'}});
 h.aggregates.push({...h.aggregates[0],document_id:'blocked',value:1234567},{...h.aggregates[0],source_url:'https://example.test/injected',value:7654321},{...h.aggregates[0],sha256:'0'.repeat(64),value:8765432});
 assert.equal(clearedAggregates(h).length,4);const p=await budgetPage(new URL('https://opax.com.au/budget'),async()=>h,block);assert.doesNotMatch(p.prerender,/1234567|7654321|8765432|example.test/);
 h.documents[0].licence.status='blocked';assert.equal((await budgetPage(new URL('https://opax.com.au/budget'),async()=>h,block)).status,503);
});

test('filtered SSR and invalid years work; missing staged load fails closed',async()=>{
 const p=await budgetPage(new URL('https://opax.com.au/budget?year=invalid&fiscal.q=Receipts'),read,block);const d=new JSDOM(p.prerender).window.document;
 assert.equal(d.querySelectorAll('[data-datatable] tbody tr').length,1);assert.equal(d.querySelector('.budget-years [aria-current]').textContent,'2026–27');assert.equal(JSON.parse(d.querySelector('[data-budget-rows]').textContent).length,4);
 assert.equal((await budgetPage(new URL('https://opax.com.au/budget'),async()=>{throw Error('missing')},block)).status,503);
});

test('actual Worker serves /budget, removes app scripts and loads styles without paid or production bindings',async()=>{
 const code=await build({entryPoints:[new URL('../src/index.ts',import.meta.url).pathname],bundle:true,platform:'browser',format:'esm',write:false,external:['node:*'],plugins:[{name:'omit-renderer',setup(b){b.onResolve({filter:/^\.\/og-render$/},()=>({path:'renderer',namespace:'budget-test'}));b.onLoad({filter:/.*/,namespace:'budget-test'},()=>({contents:'export const renderOgPng=async()=>null;export const renderOgJpeg=renderOgPng;export const renderStoryJpeg=renderOgPng;',loader:'js'}));}}]});
 const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(code.outputFiles[0].text).toString('base64'));let html='',head='',removed=false;
 globalThis.HTMLRewriter=class {handlers=[];on(s,h){this.handlers.push([s,h]);return this;}transform(response){for(const [s,h] of this.handlers){if(s==='main#main')h.element({setAttribute(){},setInnerContent(v){html=v;}});if(s==='head')h.element({append(v){head+=v;},prepend(v){head=v+head;}});if(s==='script[src]')h.element({getAttribute(){return '/app.js';},remove(){removed=true;}});}return response;}};
 const paths=[];const env={ASSETS:{async fetch(req){const p=new URL(req.url).pathname;paths.push(p);return new Response(p==='/budget/data.json'?JSON.stringify(fixture):readFileSync(new URL('../public/index.html',import.meta.url),'utf8'));}}};
 const response=await worker.fetch(new Request('https://opax.com.au/budget'),env,{});assert.equal(response.status,200);assert.match(html,/headline aggregates/);assert.match(head,/budget.css/);assert.match(head,/datatable.css/);assert.equal(removed,true);assert.ok(paths.includes('/budget/data.json'));assert.match(readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8'),/"\/budget", "\/budget\/"/);
});

test('each of the four aggregates has a server-rendered estimates-versus-actuals chart table',async()=>{
 for(const [metric,label] of Object.entries({receipts:'Receipts',payments:'Payments',underlying_cash_balance:'Underlying cash balance',net_debt:'Net debt'})){
  const p=await budgetPage(new URL('https://opax.com.au/budget?metric='+metric),read,block);const d=new JSDOM(p.prerender).window.document;
  const region=d.querySelector('.budget-chart-scroll[role="region"][tabindex="0"]');
  assert.ok(region);
  const caption=region.querySelector('.budget-chart caption');
  assert.equal(caption.textContent,label+': estimates and actuals (AUD billion)');
  assert.equal(d.getElementById(region.getAttribute('aria-labelledby')),caption);
  assert.equal(d.querySelector('[aria-label="Choose fiscal aggregate"] [aria-current]').textContent,label);
 }
});

test('malformed vintages and non-http portfolio links cannot render unsafe markup',async()=>{
 const h=structuredClone(fixture);h.releases.push({year:'2026-27"><script>alert(1)</script>'});h.portfolio_indexes.push({release:'2026-27',title:'Example portfolio',url:'javascript:alert(1)'});h.aggregates.push({...h.aggregates[0],vintage:null,value:5555555});
 const p=await budgetPage(new URL('https://opax.com.au/budget'),async()=>h,block);
 assert.equal(p.status,200);assert.doesNotMatch(p.prerender,/javascript:alert|<script>alert|5555555/);
});


test('budget source disclosures have separate summary and original-paper link stops',async()=>{
 const p=await budgetPage(new URL('https://opax.com.au/budget'),read,block);
 const d=new JSDOM(p.prerender).window.document;
 const disclosures=[...d.querySelectorAll('.budget-receipt')];
 assert.ok(disclosures.length>0);
 for(const detail of disclosures) {
  const summary=detail.querySelector(':scope > summary');
  assert.ok(summary.textContent.includes('Table 3.1'));
  assert.equal(summary.querySelector('a,button,input,[tabindex]'),null);
  const original=detail.querySelector('p > a');
  assert.equal(original.textContent,'Open the original paper');
  assert.equal(original.href,source+'#page=91');
 }
});

test('headline and comparison citations show figures in the original scale even when the chart rounds them',async()=>{
 const h=structuredClone(fixture);
 const actual={...row('2026-27','net_debt',549969,'actual'),unit:'AUD million',vintage:'FBO'};
 h.aggregates.push(actual);
 const p=await budgetPage(new URL('https://opax.com.au/budget?metric=net_debt'),async()=>h,block);
 const doc=new JSDOM(p.prerender).window.document;
 const chart=doc.querySelector('.budget-chart tbody td:last-child');
 assert.equal(chart.querySelector('strong').textContent,'550.0');
 assert.match(chart.querySelector('.budget-receipt').textContent,/\$549,969 million/);
 assert.match(doc.querySelector('.budget-cards article:nth-child(3) .budget-receipt').textContent,/-\$31\.5 billion/);
 doc.defaultView.close();
});

test('published federal amounts keep original figures, units and exact whole AUD in tables and CSV every year',async()=>{
 const hub=JSON.parse(readFileSync(new URL('../public/budget/data.json',import.meta.url),'utf8'));
 const load=async path=>path==='/budget/data.json'?hub:null;
 for(const year of new Set(hub.aggregates.map(r=>r.fiscal_year))){
  const page=await budgetPage(new URL('https://opax.com.au/budget?year='+year),load,block);
  const doc=new JSDOM(page.prerender).window.document;
  const rows=JSON.parse(doc.querySelector('[data-budget-rows]').textContent);
  const published=hub.aggregates.filter(r=>r.fiscal_year===year);
  const expected=published.map(r=>Number(r.value+(r.unit==='AUD million'?'e6':'e9')));
  assert.ok(expected.every(Number.isSafeInteger));
  assert.deepEqual(rows.map(r=>r.amount),expected);
  const csv=toCSV(rows,{...aggregateConfig,columns:aggregateConfig.columns.filter(c=>c.key==='amount')});
  assert.deepEqual(csv.split('\r\n').slice(1),expected.map(String));
  const [header,...lines]=toCSV(rows,aggregateConfig).split('\r\n');
  assert.ok(header.endsWith(',Published figure,Published unit'));
  assert.deepEqual(lines.map(line=>line.split(',').slice(-2)),published.map(r=>[String(r.value),r.unit]));
  doc.defaultView.close();
 }
});

test('forward-year search links open the cited estimates without changing the default release or historical chart',async()=>{
 const hub=JSON.parse(readFileSync(new URL('../public/budget/data.json',import.meta.url),'utf8'));
 const load=async path=>path==='/budget/data.json'?hub:null;
 const releases=[...new Set(hub.releases.map(r=>r.year))].sort();
 const forward=hub.aggregates.filter(r=>!releases.includes(r.fiscal_year));
 assert.ok(forward.length>0);
 for(const year of new Set(forward.map(r=>r.fiscal_year))){
  const page=await budgetPage(new URL('https://opax.com.au/budget?year='+year+'&metric=net_debt'),load,block);
  const doc=new JSDOM(page.prerender).window.document;
  assert.equal(doc.querySelector('.budget-years [aria-current]').textContent,year.replace('-','–'));
  assert.equal(doc.querySelectorAll('.budget-chart tbody tr').length,releases.length);
  const papers=[...doc.querySelectorAll('.budget-papers a')].map(a=>a.href);
  for(const r of forward.filter(r=>r.fiscal_year===year))assert.ok(papers.includes(r.source_url));
  doc.defaultView.close();
 }
 for(const query of ['','?year=2099-00']){
  const page=await budgetPage(new URL('https://opax.com.au/budget'+query),load,block);
  const doc=new JSDOM(page.prerender).window.document;
  assert.equal(doc.querySelector('.budget-years [aria-current]').textContent,releases.at(-1).replace('-','–'));
  doc.defaultView.close();
 }
});

test('switching metrics keeps the reader at the comparison and each chart year opens its matching releases',async()=>{
 const hub=JSON.parse(readFileSync(new URL('../public/budget/data.json',import.meta.url),'utf8'));
 const load=async path=>path==='/budget/data.json'?hub:null;
 const render=async url=>new JSDOM((await budgetPage(url,load,block)).prerender,{url:url.href}).window.document;
 const doc=await render(new URL('https://opax.com.au/budget?year=2024-25&metric=net_debt'));
 for(const a of doc.querySelectorAll('[aria-label="Budget years"] a')){
  assert.equal(new URL(a.href).searchParams.get('metric'),'net_debt');
  assert.equal(a.hash,'#budget-headlines');
 }
 const choices=[...doc.querySelectorAll('[aria-label="Choose fiscal aggregate"] a')];
 assert.equal(choices.length,4);
 for(const a of choices){
  assert.equal(new URL(a.href).searchParams.get('year'),'2024-25');
  assert.equal(a.hash,'#budget-comparison');
 }
 const payments=await render(new URL(choices.find(a=>a.textContent==='Payments').href));
 const links=[...payments.querySelectorAll('.budget-chart tbody a[href^="/budget?"]')];
 assert.equal(links.length,new Set(hub.releases.map(r=>r.year)).size);
 for(const a of links){
  assert.equal(new URL(a.href).searchParams.get('metric'),'payments');
  assert.equal(new URL(a.href).searchParams.get('year'),a.textContent.replace('–','-'));
  assert.equal(a.hash,'#budget-vintages');
 }
 const detail=await render(new URL(links.find(a=>a.textContent==='2023–24').href));
 assert.equal(detail.querySelector('[aria-label="Choose fiscal aggregate"] [aria-current]').textContent,'Payments');
 assert.match(detail.querySelector('#budget-vintages').textContent,/2023–24/);
 const rows=[...detail.querySelectorAll('#budget-table tbody tr')];
 assert.ok(rows.length>0);
 for(const row of rows)assert.equal(row.querySelector('[data-label="Aggregate"] a').textContent,'Payments');
 for(const page of [doc,payments,detail])page.defaultView.close();
});

test('budget shortcuts lead only to available sections, including the historical SA release when present',async()=>{
 const url=new URL('https://opax.com.au/budget');
 for(const withState of [false,true]){
  const load=async path=>path==='/budget/data.json'?fixture:withState?JSON.parse(readFileSync(new URL('../public/sa-budget/data.json',import.meta.url),'utf8')):null;
  const doc=new JSDOM((await budgetPage(url,load,block)).prerender).window.document;
  const links=[...doc.querySelectorAll('[aria-label="On this page"] a')];
  assert.deepEqual(links.map(a=>a.hash),['#budget-comparison','#budget-vintages','#budget-papers',...(withState?['#sa-budget']:[])]);
  for(const a of links)assert.ok(doc.querySelector(a.hash));
  if(withState)assert.match(links.at(-1).textContent,/South Australia.*2015–16/);
  doc.defaultView.close();
 }
});
