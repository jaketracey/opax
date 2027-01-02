import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import {toCSV,applyQuery} from '../public/datatable.js';
import {govAdvertisingTableConfig,hydrateRegisterTables} from '../public/register-tables.js';
import {workerFetch} from './helpers/worker-fetch.mjs';
import {pythonSkip,runPython} from './helpers/python.mjs';
const bundle=await build({entryPoints:[new URL('../src/gov-advertising.ts',import.meta.url).pathname],bundle:true,platform:'browser',format:'esm',write:false});
const {govAdvertisingPage,clearedAdvertising,advertisingTableRows,govAdvertisingReady}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const hub=JSON.parse(readFileSync(new URL('../../data/staged/vic-advertising/hub.json',import.meta.url)));
const block=(title,text,links='')=>`<h1>${title}</h1><p>${text}</p>${links}`;
const render=(h=hub,query='')=>govAdvertisingPage(new URL('https://opax.test/register/gov-advertising'+query),async()=>h,block);

test('VIC shared register server renders published totals, latest advertisers and source blocks',async()=>{
 assert.equal(clearedAdvertising(hub).length,hub.rows.length);
 const result=await render();assert.equal(result.status,200);
 const doc=new JSDOM(result.prerender).window.document;
 assert.equal(doc.querySelectorAll('[data-datatable] tbody tr').length,25);
 assert.ok(JSON.parse(doc.querySelector('[data-dt-page]').textContent).rows.every(r=>r.financial_year==='2024-25'));
 assert.equal(doc.querySelectorAll('#advertising-departments + p + .gov-advertising-cards article').length,10);
 assert.equal(doc.querySelectorAll('.gov-advertising-description').length,10);
 assert.match(result.prerender,/Tables without a published total are not summed/);
 for(const card of doc.querySelectorAll('.gov-advertising-card')){
  assert.equal(card.querySelectorAll('.gov-advertising-receipt').length,1);
  assert.match(card.textContent,/Report year[\s\S]*Snapshot 18 Oct 2026[\s\S]*CC BY 4.0/);
 }
 assert.match(doc.querySelector('#advertising-sources').textContent,/Report year[\s\S]*Snapshot[\s\S]*CC BY 4.0/);
 assert.match(result.prerender,/Document SHA-256/);
 assert.match(result.prerender,/\$[\d.]+m/);assert.doesNotMatch(result.prerender,/\$[\d.]+M\b/);
});

test('plain receipt dates and a single page source block retain full timestamps in provenance and CSV',async()=>{
 const result=await render(),doc=new JSDOM(result.prerender).window.document;
 assert.equal(doc.querySelectorAll('#advertising-sources').length,1);
 for(const receipt of doc.querySelectorAll('.gov-advertising-receipt')){
  assert.match(receipt.textContent,/Snapshot \d{1,2} [A-Z][a-z]{2} \d{4}/);
  assert.doesNotMatch(receipt.textContent,/\d{4}-\d\d-\d\dT|\.\d{4,}/);
  assert.ok(receipt.closest('.gov-advertising-card,#advertising-sources'),'Repeated section receipt outside a card/source block');
 }
 const rows=advertisingTableRows(clearedAdvertising(hub),[]),config=govAdvertisingTableConfig(rows);
 assert.equal(rows[0].snapshot,hub.rows[0].snapshot);
 assert.equal(config.columns.find(c=>c.key==='snapshot').type,'date');
 assert.ok(toCSV(rows,config).includes(hub.rows[0].snapshot));
});

test('authorised description stays page/CSV/search text without creating person entities, links or facets',{skip:pythonSkip(['openpyxl'])},async()=>{
 const fixture=JSON.parse(runPython(['-c',"import sys,json;sys.path.insert(0,'tests');from test_vic_advertising import private_description_fixture;print(json.dumps(private_description_fixture()))"]));
 const name='Avery Fenwick',h=fixture.hub;
 assert.ok(JSON.stringify(fixture.hub).includes(name)); // Record text also survives the shared future app asset.
 assert.equal(clearedAdvertising(h).length,1);
 const rows=advertisingTableRows(clearedAdvertising(h),[]),config=govAdvertisingTableConfig(rows);
 assert.ok(JSON.stringify(rows).includes(name));assert.ok(toCSV(rows,config).includes(name));
 assert.equal(applyQuery(rows,config,{q:name}).total,1);
 assert.ok(!JSON.stringify(applyQuery(rows,config,{}).facets).includes(name));
 assert.equal(config.primaryLink(rows[0]),null);
 assert.equal(rows[0].entity,'Department of Example Services');
 assert.ok(!Object.keys(rows[0]).some(k=>/^person|identity|subject/.test(k)));
 assert.equal(rows[0].agency_href,null);
 const page=await render(h,'?advertising.f.financial_year='+encodeURIComponent(JSON.stringify(['2024-25'])));assert.equal(page.status,200);assert.ok(page.prerender.includes(name));
 const shown=new JSDOM(page.prerender).window.document;
 assert.equal([...shown.querySelectorAll('a')].filter(a=>a.textContent.includes(name)||a.getAttribute('href')?.includes('/subject/person/')).length,0);
 const dom=new JSDOM((await render(h)).prerender,{url:'https://opax.test/register/gov-advertising'});
 const observer=globalThis.MutationObserver;globalThis.MutationObserver=dom.window.MutationObserver;
 try{
  dom.window.fetch=async()=>{throw Error('No external network in hydration test')};
  hydrateRegisterTables(dom.window.document);await new Promise(setImmediate);
  assert.ok(dom.serialize().includes(name));
  assert.equal([...dom.window.document.querySelectorAll('a')].filter(a=>a.textContent.includes(name)).length,0);assert.equal(dom.window.document.querySelectorAll('[data-datatable] tbody tr').length,1);
 }finally{dom.window.document.body.replaceChildren();await new Promise(setImmediate);globalThis.MutationObserver=observer;dom.window.close()}
 // Person-like values cannot become an organisation or a media-channel facet,
 // even if a caller supplies a plausible directory entry or unknown identity keys.
 for(const key of ['entity','media_type']){
  const altered=structuredClone(h);altered.rows[0][key]=name;assert.deepEqual(clearedAdvertising(altered),[],key);
  const projected=advertisingTableRows(altered.rows,[{id:'a-aaaaaaaaaaaaaaaaaaaa',name}]);
  assert.ok(!JSON.stringify(applyQuery(projected,govAdvertisingTableConfig(projected),{}).facets).includes(name));
  assert.equal(projected[0].agency_href,null);
 }
 for(const key of ['campaign','category','table_heading','basis','measure','period_note','campaign_period']){
  const altered=structuredClone(h);altered.rows[0][key]=name;assert.equal(clearedAdvertising(altered).length,1,key);
 }
 const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('No external network in privacy test')};
 try{
  const sitemap=await workerFetch('/sitemap.xml',{VIC_ELECTION_HUB_ENABLED:'false'}, {},{assets:{'/gov-advertising/data.json':h,'/crawl/sitemap.xml':'<?xml version="1.0"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></sitemapindex>'}});
  assert.equal(sitemap.status,200);assert.ok(!(await sitemap.text()).includes(name));
  const mcpBundle=await build({entryPoints:[new URL('../src/community-mcp.ts',import.meta.url).pathname],bundle:true,platform:'node',format:'esm',write:false});
  const {communityMcp}=await import('data:text/javascript;base64,'+Buffer.from(mcpBundle.outputFiles[0].text).toString('base64'));
  const env={COMMUNITY_ENABLED:'true',COMMUNITY_ORIGIN:'https://opax.test',COMMUNITY_DB:{prepare(sql){return {bind(){return this},async first(){return sql.startsWith('SELECT')?{id:'fixture-member',key_id:'fixture-key'}:{hits:1}},async run(){return {success:true}}}}},ASSETS:{fetch:async()=>Response.json(h)}};
  const response=await communityMcp(new Request('https://opax.test/mcp',{method:'POST',headers:{authorization:'Bearer opax_'+'A'.repeat(43),accept:'application/json, text/event-stream','content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'search_records',arguments:{query:'Example Services'}}})}),env,async()=>Response.json({results:rows.map(r=>({title:r.campaign,entity:r.entity,href:'/register/gov-advertising'}))}));
  assert.equal(response.status,200);const text=await response.text();assert.ok(text.includes(name));assert.ok(text.includes('Example Services'));assert.ok(!text.includes('/subject/person/'));
 }finally{globalThis.fetch=originalFetch}
});

test('the approved promoted snapshot remains readable',async()=>{
 const live=JSON.parse(readFileSync(new URL('../public/gov-advertising/data.json',import.meta.url)));
 assert.equal(clearedAdvertising(live).length,live.rows.length);
 assert.equal((await render(live)).status,200);
});

test('VIC money, raw units, GST wording, snapshots and table hashes survive CSV and filtering',()=>{
 const rows=advertisingTableRows(clearedAdvertising(hub),[]),config=govAdvertisingTableConfig(rows);
 const page=applyQuery(rows,config,{filters:{financial_year:['2024-25'],record_kind:['advertiser']}});
 assert.equal(page.total,10);
 const csv=toCSV(page.rows,config);
 for(const value of ['Advertising expenditure (ex. GST)','Source unit','Published amount','Source snapshot','Table SHA-256','Copyright State Government of Victoria'])assert.ok(csv.includes(value),value);
 assert.doesNotMatch(csv,/finance.gov.au/);
});

test('private supplier and unknown fields never reach page, CSV or table search',async()=>{
 const changed=structuredClone(hub);
 changed.rows[0].supplier='PRIVATE SUPPLIER SENTINEL';changed.rows[0].supplier_kind='organisation';changed.rows[0].private_contact='PRIVATE FIELD SENTINEL';
 const result=await render(changed),rows=advertisingTableRows(clearedAdvertising(changed),[]),config=govAdvertisingTableConfig(rows);
 assert.doesNotMatch(result.prerender,/PRIVATE SUPPLIER SENTINEL|PRIVATE FIELD SENTINEL/);
 assert.match(result.prerender,/individual supplier \(withheld\)/);
 assert.doesNotMatch(toCSV(rows,config),/PRIVATE SUPPLIER SENTINEL|PRIVATE FIELD SENTINEL/);
 assert.equal(applyQuery(rows,config,{q:'PRIVATE SUPPLIER SENTINEL'}).total,0);
});

test('held licence, source amount, provenance and reconciliation corruption close the snapshot',async()=>{
 for(const mutate of [h=>h.documents[0].licence.status='held',h=>h.documents[0].licence.scope_sha256='0'.repeat(64),
  h=>h.rows[0].total_cents++,h=>h.rows[0].source_value='$0',h=>h.rows[0].sha256='0'.repeat(64),
  h=>h.reconciliation[0].sum_cents++,h=>h.reconciliation[0].tolerance_cents++,h=>h.reconciliation=[]]){
  const h=structuredClone(hub);mutate(h);assert.deepEqual(clearedAdvertising(h),[]);
  assert.equal((await render(h)).status,503);
 }
});

test('readiness endpoint reflects cleared data independently of the static Money link',async()=>{
 const request=new Request('https://opax.test/gov-advertising/ready.json');
 assert.deepEqual(await(await govAdvertisingReady(request,async()=>null)).json(),{ready:false,count:0});
 assert.deepEqual(await(await govAdvertisingReady(request,async()=>hub)).json(),{ready:true,count:hub.rows.length});
 const h=structuredClone(hub);h.documents[0].licence.status='held';
 assert.deepEqual(await(await govAdvertisingReady(request,async()=>h)).json(),{ready:false,count:0});
 assert.equal((await govAdvertisingReady(new Request(request,{method:'POST'}),async()=>hub)).status,405);
});

test('VIC invalid and duplicate filters are rejected',async()=>{
 assert.equal((await render(hub,'?advertising.q=a&advertising.q=b')).status,400);
 assert.equal((await render(hub,'?unknown=1')).status,400);
 assert.equal((await render(hub,'?advertising.page=999')).status,404);
});

test('the advertising guide compares like-for-like annual totals and separates overlapping breakdowns',async()=>{
 const result=await render();
 const doc=new JSDOM(result.prerender,{url:'https://opax.test/register/gov-advertising'}).window.document;
 assert.equal(doc.querySelector('.money-amount').textContent,'$97 million');
 assert.match(doc.querySelector('.ad-overview').textContent,/Victoria’s historical series reports \$103\.3 million for 2023–24/);
 assert.match(doc.querySelector('.ad-overview').textContent,/Excludes GST/);
 const history=doc.querySelector('.ad-history');
 assert.equal(history.open,false);
 assert.equal(history.querySelectorAll('li').length,12);
 const purposes=doc.querySelectorAll('.ad-overview > div:last-child li');
 assert.deepEqual([...purposes].map(li=>li.querySelector('a').textContent),['$76.3m','$12.3m','$8.4m']);
 assert.ok([...purposes].every(li=>li.querySelector('a').hostname==='www.vic.gov.au'));
 const channels=doc.querySelector('[aria-labelledby=advertising-channels]');
 assert.equal(channels.querySelectorAll('li').length,8);
 assert.match(channels.textContent,/Digital\/Social/);
 assert.equal(doc.querySelector('.gov-advertising-description').closest('details').open,false);
 const form=doc.querySelector('.money-lookup');
 const target=new URL(form.action);
 assert.equal(target.hash,'#advertising-records');
 target.searchParams.set(form.querySelector('input').name,'Visit Victoria');
 const filtered=new JSDOM((await render(hub,target.search)).prerender).window.document;
 const selected=JSON.parse(filtered.querySelector('[data-dt-page]').textContent);
 assert.ok(selected.total>0 && selected.total<hub.rows.length);
 assert.ok(selected.rows.some(row=>row.entity==='Visit Victoria'));
 assert.equal(filtered.querySelector('.money-amount').textContent,'$97 million');
});

test('Victorian advertisers cannot link to a namesake in the Commonwealth agency list',()=>{
 const rows=advertisingTableRows(clearedAdvertising(hub),[{id:'a-d4372395cb3a18c0bf9b',name:'Department of Education'}]).filter(r=>r.entity==='Department of Education');
 assert.equal(rows.length,2);
 assert.ok(rows.every(r=>r.agency_href===null));
});

test('campaign costs state their coverage and link to the exact filtered table',async()=>{
 const doc=new JSDOM((await render()).prerender,{url:'https://opax.test/register/gov-advertising'}).window.document;
 const link=doc.querySelector('a[data-campaign-costs]');
 assert.match(link.textContent,/2017–18 and 2018–19/);
 const url=new URL(link.href);
 assert.equal(url.hash,'#advertising-records');
 const dest=new JSDOM((await render(hub,url.search)).prerender).window.document;
 const page=JSON.parse(dest.querySelector('[data-dt-page]').textContent);
 assert.equal(page.total,1035);
 assert.ok(page.rows.every(r=>r.record_kind==='campaign cost'));
 const notes=doc.querySelector('.ad-variants');
 assert.match(notes.textContent,/2015–16.*74\.9 million.*74\.6 million/s);
 assert.match(notes.textContent,/2017–18.*105\.8 million.*105\.7 million/s);
 assert.match(notes.textContent,/2023–24.*103\.3 million.*103\.2 million.*103,239,222/s);
 assert.ok([...notes.querySelectorAll('a')].every(a=>a.hostname==='www.vic.gov.au'));
});

test('the table and download carry the corrected periods and preserve the original amounts',()=>{
 const rows=advertisingTableRows(clearedAdvertising(hub),[]);
 const reviewed=rows.filter(r=>r.period_source_sha256);
 assert.equal(reviewed.length,60);
 assert.equal(reviewed.filter(r=>r.period_note).length,50);
 assert.ok(reviewed.every(r=>r.period_source_snapshot && /^[a-f0-9]{64}$/.test(r.period_source_sha256)));
 assert.deepEqual(rows.map(r=>r.source_value),hub.rows.map(r=>r.source_value||null));
 const config=govAdvertisingTableConfig(rows);
 const csv=toCSV(reviewed,config);
 for(const field of ['campaign_period','period_note']){
  assert.ok(config.columnsVisible.includes(field));
  for(const row of reviewed)if(row[field])assert.ok(csv.includes(row[field]));
 }
 assert.ok(csv.includes(reviewed[0].period_source_sha256));
});

test('advertising year searches keep exact campaign names and report source date gaps separately',async()=>{
 const rows=advertisingTableRows(clearedAdvertising(hub),[]),config=govAdvertisingTableConfig(rows);
 const find=q=>applyQuery(rows,config,{q});
 for(const q of ['Seasonal Influenza 2018–19','2018/19 Seasonal Influenza','Seasonal Influenza FY2018-19']){
  const page=find(q);assert.equal(page.total,5);
  assert.ok(page.rows.every(r=>r.financial_year==='2018-19' && !r.campaign_period && /leaves the duration blank/.test(r.period_warning)));
 }
 assert.equal(find('Seasonal Influenza 2024-25').total,0);
 assert.equal(find('2016–17 Summer campaign').total,5);
 assert.equal(find('2017-18').total,rows.filter(r=>r.financial_year==='2017-18').length);
 const warnings=rows.filter(r=>r.period_warning);
 assert.equal(warnings.length,15);
 assert.equal(warnings.filter(r=>r.period_note?.includes('2017–18')).length,10);
 const csv=toCSV(warnings,config);
 assert.ok(csv.includes('OPAX date check'));
 for(const r of warnings)assert.ok(csv.includes(r.period_warning));
 const doc=new JSDOM((await render(hub,'?advertising.q=Revolutions+2018-19')).prerender).window.document;
 const first=doc.querySelector('#gov-advertising-table tbody tr');
 assert.match(first.textContent,/2017–18 ended before the listed start date/);
 assert.match(first.textContent,/Campaign spanned the 2017–18 and 2018–19 financial years/);
});

test('repeated advertising totals show each report year beside the figure and link to both versions',async()=>{
 const filter=new URLSearchParams({'advertising.f.financial_year':'["2015-16"]','advertising.f.record_kind':'["published total"]'});
 const doc=new JSDOM((await render(hub,'?'+filter)).prerender).window.document;
 const rows=[...doc.querySelectorAll('#gov-advertising-table tbody tr')];
 const comparison=[...doc.querySelectorAll('.ad-variants li')].find(li=>li.textContent.includes('2015–16'));
 const amounts=rows.map(row=>row.querySelector('[data-label="Published amount / unit"]').textContent);
 assert.deepEqual(amounts.sort(),['$74.6 · AUD million · 2018–19 report','$74.6 · AUD million · 2023–24 report','$74.9 · AUD million · Historical series']);
 for(const row of rows){
  const link=row.querySelector('[data-label="Original source / table"] a');
  const reference=[...comparison.querySelectorAll('a')].find(a=>a.href===link.href);
  assert.ok(reference && row.textContent.includes(reference.textContent));
 }
 assert.equal(doc.querySelectorAll('.ad-variants li').length,3);
});

test('advertiser search keeps the combined spend distinct from individual examples',async()=>{
 const query='?advertising.q='+encodeURIComponent('School Savings Bonus');
 const doc=new JSDOM((await render(hub,query)).prerender).window.document;
 const row=[...doc.querySelectorAll('#gov-advertising-table tbody tr')].find(tr=>tr.textContent.includes('2024-25'));
 assert.match(row.textContent,/\$8,400,320 · AUD · Advertiser total across campaigns/);
 const rows=advertisingTableRows(clearedAdvertising(hub),[]);
 const advertisers=rows.filter(r=>r.record_kind==='advertiser');
 assert.equal(advertisers.length,40);
 assert.ok(advertisers.every(r=>r.source_display.includes('Advertiser total')));
 assert.ok(rows.filter(r=>r.record_kind!=='advertiser').every(r=>!r.source_display.includes('Advertiser total')));
 const csv=toCSV(advertisers,govAdvertisingTableConfig(rows));
 assert.ok(csv.includes('8400320') && csv.includes('"$8,400,320"') && csv.includes('examples are not separately costed'));
});

test('the report directory names all 15 sources and covers their full years and campaign tables',async()=>{
 const shuffled=structuredClone(hub);
 shuffled.rows.reverse();
 const doc=new JSDOM((await render(shuffled,'?advertising.q=Revolutions+2018-19')).prerender).window.document;
 const directory=[...doc.querySelectorAll('#advertising-sources summary')].find(s=>s.textContent==='All reports and licences').parentElement;
 assert.equal(directory.open,true,'Campaign sources stay visible when Back reloads the register');
 const links=[...directory.querySelectorAll('a[href^="https://www.vic.gov.au/"]')];
 assert.equal(links.length,15);
 assert.equal(new Set(links.map(a=>a.textContent)).size,links.length);
 assert.deepEqual(new Set(links.map(a=>a.href)),new Set(hub.documents.map(d=>d.url)));
 assert.doesNotMatch(directory.textContent,/HTML table \d+ row/);
 for(const a of links){
  const rows=hub.rows.filter(r=>r.source_url===a.href);
  const first=rows[0];
  const years=rows.map(r=>r.financial_year).sort();
  if(first.report_year)assert.ok(a.textContent.includes(first.report_year.replace('-','–')));
  if(years[0]!==years.at(-1)){
   assert.ok(a.textContent.includes(years[0].replace('-','–')+' to '+years.at(-1).replace('-','–')));
   assert.match(a.textContent,first.report_year?/annual totals/i:/historical series/i);
  }
  if(first.record_kind==='campaign cost'){
   assert.match(a.textContent,/campaign costs/i);
   assert.ok(a.textContent.includes(first.entity) && a.textContent.includes(rows.at(-1).entity));
   assert.ok(a.closest('li').textContent.includes(new Set(rows.map(r=>r.table_id)).size+' campaign tables'));
  }
  if(first.record_kind==='advertiser')assert.match(a.textContent,/advertisers/i);
  assert.equal(a.closest('li').querySelector('a[href*="creativecommons.org"]').href,first.licence.url);
 }
});

test('every rounding comparison leads to its own published total with the printed unit and coordinate',async()=>{
 const doc=new JSDOM((await render()).prerender).window.document;
 const checks=[...doc.querySelectorAll('#advertising-sources summary')].find(s=>s.textContent.startsWith('How the figures were checked')).parentElement;
 const items=[...checks.querySelectorAll('li')];
 assert.equal(items.length,20);
 assert.equal(checks.querySelectorAll('li a').length,items.length);
 for(const c of hub.reconciliation.filter(c=>c.check==='Published table total')){
  const total=hub.rows.find(r=>r.record_kind==='published total' && r.table_id===c.table_id && r.financial_year===c.financial_year);
  const item=items.find(li=>li.textContent.includes(total.source_locator));
  const link=item.querySelector('a');
  assert.equal(link.href,total.source_url);
  for(const part of [total.financial_year.replace('-','–'),total.source_value,total.unit])assert.ok(link.textContent.includes(part),part);
  assert.match(link.textContent,total.unit==='AUD million'?/annual total/i:/media channels/i);
  assert.ok(item.textContent.includes(c.comparison));
  assert.ok(!item.textContent.includes(c.table_id));
 }
});
