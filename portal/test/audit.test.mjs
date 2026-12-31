import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';
import { auditPage, auditReader } from '../src/audit.ts';
import { auditComplete, filterAudit } from '../public/audit.js';
import { auditCrawlEntries, addAuditDiscovery, sitemapFiles } from '../../scripts/build_crawl_catalog.mjs';
import { CATALOG_KINDS } from '../src/catalog-search.ts';

const checkout = new URL('../../', import.meta.url);
const publicRoot = new URL('../public/', import.meta.url);
const fixture = {schema:1,complete:true,count:1,listed:1,generated_at:'2026-10-10T00:00:00Z',policy:{copyright_notice:'© The State of Queensland (Queensland Audit Office) 2026'},reports:[{
 id:'qao-2025-26-1',number:1,year:'2025-26',report_label:'Report 1: 2025–26',title:'Example audit',tabled_date:'2026-01-02',sectors:['Health'],entities:['Queensland Health'],canonical_url:'https://www.qao.qld.gov.au/reports-resources/reports-parliament/example',pdf_url:'https://www.qao.qld.gov.au/sites/default/files/report.pdf',
 licence:{checked:true,status:'cc-by-4.0',licence_url:'https://creativecommons.org/licenses/by/4.0/',exceptions:[],body_skipped:false},
 recommendations:[{number:3,text:'Keep Jane Citizen’s redaction.',html:'<p>Keep Jane Citizen’s <em>redaction</em>.</p>',addressed_to:'Queensland Health',source_text:"QAO's text"}]}]};
// Exporter/parser behaviour is tested by qao_loader_test.py separately.
// Node deploy CI reads these fixtures and needs no Python network packages.
const fixtureRoot = new URL('./fixtures/audit-export/',import.meta.url);
const files = Object.fromEntries(readdirSync(fixtureRoot).map(name=>[name,readFileSync(new URL(name,fixtureRoot),'utf8')]));
const read = async path => path.startsWith('/audit/') ? JSON.parse(files[path.replace('/audit/','')]) : JSON.parse(readFileSync(new URL(path.slice(1),publicRoot),'utf8'));
const manifest = await read('/audit/manifest.json');
const index = await read('/audit/index.json');
const block = (heading,text,links='') => `<section id="prerender"><h1>${heading}</h1><p>${text}</p>${links}</section>`;

test('QAO weekly refresh stays held before catalogue promotion and preserves a held source',()=> {
 execFileSync('python3',[new URL('../../scripts/vm/test_qao_refresh.py',import.meta.url).pathname],{cwd:checkout,encoding:'utf8'});
});

test('audit export reconciles source URLs, attribution and exact agency-only joins',()=> {
 assert.equal(manifest.count,index.records.length); assert.equal(manifest.listed,manifest.count);
 assert.equal(manifest.attribution.source,'Source: Queensland Audit Office, CC BY 4.0');
 assert.match(manifest.attribution.copyright_notice,/State of Queensland/);
 const records = JSON.parse(files['reports-1.json']).records;
 assert.deepEqual(records[0].entity_links,{'Queensland Health':'/subject/agency/health'});
 assert.ok(index.records.every(r=>r.canonical_url.startsWith('https://www.qao.qld.gov.au/')));
 assert.doesNotMatch(JSON.stringify(records),/\/subject\/person|person_id|person_links|summary/);
});

test('audit directory filters title, report year, sector and exact entity, with SSR facts',async()=> {
 for(const [key,value] of [['q','example'],['year','2025-26'],['sector','Health'],['entity','Queensland Health']]) {
  assert.equal(filterAudit(index.records,new URLSearchParams({[key]:value})).length,1);
  assert.equal(filterAudit(index.records,new URLSearchParams({[key]:'missing'})).length,0);
 }
 const page = await auditPage(null,new URL('https://opax.com.au/audit'),read,block);
 assert.equal(page.status,200); assert.match(page.prerender,/<section id="prerender">/);
 for(const word of ['Title','Tabled','Sector','Entities','2026-01-02','qao-2025-26-1']) assert.ok(page.prerender.includes(word),word);
 assert.equal((page.prerender.match(/class="ui-pop ui-source"/g)||[]).length,1);
 assert.doesNotMatch(page.prerender,/\/subject\/person\//);
});

test('audit detail has numbered verbatim QAO text, one dated meta line, SourceLine, authoritative and PDF links',async()=> {
 const page = await auditPage('qao-2025-26-1',new URL('https://opax.com.au/audit/qao-2025-26-1'),read,block);
 assert.equal(page.status,200); assert.match(page.prerender,/<h1>Example audit<\/h1><p>Report 1, 2025–26 · Tabled 2 Jan 2026<\/p>/);
 assert.doesNotMatch(page.prerender,/2026-01-02|Tabled date|<dl|ui-tag">QAO/);
 assert.match(page.prerender,/<ol class="audit-recommendations"><li value="3">/);
 assert.ok(page.prerender.includes('Keep Jane Citizen’s <em>redaction</em>.'));
 assert.equal((page.prerender.match(/In the Queensland Audit Office’s words/g)||[]).length,1);
 assert.match(page.prerender,/href="\/subject\/agency\/health"/);
 assert.equal((page.prerender.match(/class="ui-pop ui-source"/g)||[]).length,1);
 assert.match(page.prerender,/Updated 10 Oct 2026 · <span class="ui-source-name">Source: Queensland Audit Office report page, CC BY 4.0<\/span>/);
 assert.match(page.prerender,/class="ui-sheet-licence"><a href="https:\/\/creativecommons.org\/licenses\/by\/4.0\/">CC BY 4.0<\/a>/);
 assert.match(page.prerender,/Read the report on qao.qld.gov.au ↗/);assert.doesNotMatch(page.prerender,/class="ui-button"/);
 for(const href of [fixture.reports[0].canonical_url,fixture.reports[0].pdf_url,'https://creativecommons.org/licenses/by/4.0/']) assert.ok(page.prerender.includes(`href="${href}"`));
 assert.doesNotMatch(page.prerender,/\/subject\/person|Machine-written/);
});

test('only reviewed HTML introductions distinguish identical advice for different recipients',async()=> {
 const row=structuredClone(fixture.reports[0]);
 const item={...row.recommendations[0],html:'<p>Check the records.</p>',text:'Check the records.',provenance:'html'};
 const advice=(number,name)=>({...item,number,addressed_to:name,source_intro:'We recommend that '+name+':'});
 row.recommendations=[
  advice(9,'the Brisbane City Council'),
  {...advice(10,'a previous item'),source_intro:undefined},
  advice(11,'the Council of the City of Gold Coast'),
  {...advice(12,'the wrong recipient'),addressed_to:'another body'},
  {...advice(13,'a PDF name'),provenance:'pdf p.4',page:4},
  advice(14,'Research & Monitoring'),
 ];
 const render=()=>auditPage(row.id,new URL('https://opax.com.au/audit/'+row.id),
  async path=>path.includes('reports-')?{records:[row]}:read(path),block);
 const page=await render();
 assert.equal((page.prerender.match(/class="audit-intro"/g)||[]).length,3);
 for(const [number,name] of [[9,'the Brisbane City Council'],[11,'the Council of the City of Gold Coast'],[14,'Research &amp; Monitoring']]){
  assert.ok(page.prerender.includes(`<li value="${number}"><p class="audit-intro"><strong>We recommend that ${name}:</strong></p>${item.html}`));
 }
 assert.doesNotMatch(page.prerender,/a previous item|the wrong recipient|another body|a PDF name/);
 assert.equal((page.prerender.match(/Check the records\./g)||[]).length,6);
 row.licence.body_skipped=true;
 assert.doesNotMatch((await render()).prerender,/audit-intro|Check the records|Brisbane City Council/);
});

test('audit detail preserves alphabetic source markers and leaves unpublished numbers unnumbered',async()=> {
 const record=structuredClone(fixture.reports[0]);record.recommendations[0].html='<p>Source words</p><ol type="a" start="3"><li value="5">A source subpoint.</li></ol>';
 const render=async row=>auditPage(row.id,new URL('https://opax.com.au/audit/'+row.id),async path=>path.includes('reports-')?{records:[row]}:read(path),block);
 const numbered=await render(record);assert.ok(numbered.prerender.includes(record.recommendations[0].html));
 record.recommendations[0].number=null;
 const unknown=await render(record);assert.match(unknown.prerender,/<li class="audit-unnumbered">/);
 record.recommendations[0].html='<ol type="a" onclick="unsafe"><li>Changed.</li></ol>';
 const unsafe=await render(record);assert.doesNotMatch(unsafe.prerender,/onclick|Changed\./);assert.ok(unsafe.prerender.includes('Keep Jane Citizen’s redaction.'));
});

test('QAO report details recognise the new official path and still reject unrelated URLs', async () => {
 const row = structuredClone(fixture.reports[0]);
 const render = canonical_url => auditPage(row.id, new URL('https://opax.com.au/audit/' + row.id),
  async path => path.includes('reports-') ? {records: [{...row, canonical_url}]} : read(path), block);
 const url = 'https://www.qao.qld.gov.au/reports-parliament/water-2026';
 const page = await render(url);
 assert.equal(page.status, 200);
 const links = Array.from(page.prerender.matchAll(/<a\b[^>]*\shref="([^"]+)"/g), match => match[1]);
 assert.ok(links.some(href => href === url));
 for (const other of ['https://www.qao.qld.gov.au/news/report','https://example.org/reports-parliament/report'])
  assert.equal((await render(other)).status, 404);
});

test('QAO bullet and alphabetic fixture layouts retain their exported markers',async()=> {
 // Synthetic words exercise the accepted source layouts without adding held text.
 for(const list of ['<ul style="list-style-type:disc"><li>Fixture subpoint.</li></ul>',
     '<ol type="a"><li>Fixture subpoint.</li></ol>']) {
  const record=structuredClone(fixture.reports[0]);
  record.recommendations[0].html='<p>Fixture recommendation.</p>'+list;
  record.recommendations[0].text='Fixture recommendation. Fixture subpoint.';
  const page=await auditPage(record.id,new URL('https://opax.com.au/audit/'+record.id),async path=>path.includes('reports-')?{records:[record]}:read(path),block);
  assert.equal(page.status,200);assert.ok(page.prerender.includes(record.recommendations[0].html));
  if(list.startsWith('<ul'))assert.doesNotMatch(record.recommendations[0].html,/<ol/);
 }
});

test('plain numbered lists and printed literal markers render without changing their type',async()=> {
 for(const html of ['<ol><li>First.</li><li>Second.</li></ol>',
     '<ol type="A" start="3"><li value="5">Words</li></ol>',
     '<ul style="list-style-type:none"><li>i. Literal.</li><li>ii. Literal.</li></ul>']) {
  const record=structuredClone(fixture.reports[0]);record.recommendations[0].html=html;
  const page=await auditPage(record.id,new URL('https://opax.com.au/audit/'+record.id),async path=>path.includes('reports-')?{records:[record]}:read(path),block);
  assert.ok(page.prerender.includes(html),html);
 }
 const record=structuredClone(fixture.reports[0]);record.recommendations[0].html='<ul style="list-style-type:disc;background:red"><li>Unsafe CSS.</li></ul>';
 const page=await auditPage(record.id,new URL('https://opax.com.au/audit/'+record.id),async path=>path.includes('reports-')?{records:[record]}:read(path),block);
 assert.doesNotMatch(page.prerender,/background|Unsafe CSS/);
});

test('audit discovery uses report ids; sitemap type counts reconcile and incomplete catalogues stay absent',()=> {
 assert.equal(auditComplete(manifest),true);
 const groups={static:[]};addAuditDiscovery(groups,manifest);
 const output=sitemapFiles(groups);assert.equal(output.counts.audit,manifest.count);assert.equal(output.counts.static,1);
 assert.deepEqual(auditCrawlEntries(manifest),[{path:'/audit/qao-2025-26-1',lastmod:'2026-10-10'}]);
 assert.match(output.files.find(f=>f.path==='/sitemaps/audit-1.xml').body,/qao-2025-26-1/);
 assert.doesNotMatch(JSON.stringify(auditCrawlEntries(manifest)),/Citizen|Example audit|person/);
 for(const bad of [{...manifest,complete:false},{...manifest,count:2},null]) {const g={static:[]};addAuditDiscovery(g,bad);assert.equal('audit' in g,false);}
});

test('audit Worker routes give bad/unknown ids a 404 and noindex without external requests',async()=> {
 const compiled=await build({entryPoints:[new URL('../src/index.ts',import.meta.url).pathname],bundle:true,platform:'browser',format:'esm',write:false,external:['node:*'],plugins:[{name:'omit-renderer',setup(b){b.onResolve({filter:/^\.\/og-render$/},()=>({path:'renderer',namespace:'audit-test'}));b.onLoad({filter:/.*/,namespace:'audit-test'},()=>({contents:'export const renderOgPng=async()=>null;export const renderOgJpeg=renderOgPng;export const renderStoryJpeg=renderOgPng;',loader:'js'}));}}]});
 const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
 globalThis.HTMLRewriter=class{on(){return this}transform(res){return res}};
 const paths=[];const env={COMMUNITY_ORIGIN:'https://opax.com.au',ASSETS:{async fetch(req){const path=new URL(req.url).pathname;paths.push(path);if(path==='/')return new Response(readFileSync(new URL('index.html',publicRoot)));const body=files[path.slice('/audit/'.length)];return new Response(body||'missing',{status:body?200:404})}}};
 for(const alias of ['/audit/%71ao-2025-26-1','/audit/qao-2025-26-%31','/audit/qao-2025-26-1/','/audit/']) {
  const response=await worker.fetch(new Request('https://opax.com.au'+alias+'?ref=source'),env,{});
  assert.equal(response.status,301,alias);assert.equal(response.headers.get('location'),'https://opax.com.au'+(alias==='/audit/'?'/audit':'/audit/qao-2025-26-1')+'?ref=source');
 }
 for(const path of ['/audit','/audit/qao-2025-26-1'])assert.equal((await worker.fetch(new Request('https://opax.com.au'+path),env,{})).status,200);
 for(const id of ['null','NULL','undefined','%6Eull','unknown','qao-9999-1','qao-2025-26-1/extra','%ZZ']) {
  const response=await worker.fetch(new Request('https://opax.com.au/audit/'+id),env,{});
  assert.equal(response.status,404,id);assert.equal(response.headers.get('x-robots-tag'),'noindex');
 }
 assert.ok(paths.every(p=>p==='/'||/^\/(?:audit|graph|suppliers|grants)\//.test(p)||p==='/suppliers.json'||p==='/table-private-identities.json'));
 assert.equal(CATALOG_KINDS.has('audit report'),true);
});

test('accepted worktree audit assets reconcile their live sitemap and counts',()=> {
 // Run only after acquisition/export, independently of the offline parser tests.
 const actual=JSON.parse(readFileSync(new URL('audit/manifest.json',publicRoot)));
 assert.equal(auditCrawlEntries(actual).length,actual.count);
 const crawl=JSON.parse(readFileSync(new URL('crawl/manifest.json',publicRoot)));
 assert.equal(crawl.counts.audit,actual.count);
 const search=JSON.parse(readFileSync(new URL('search-catalog/manifest.json',publicRoot)));
 assert.equal(search.counts['audit report'],actual.count);
});
