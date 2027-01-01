import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import { instrumentCrawlEntries, addInstrumentDiscovery, llmsText, sitemapFiles } from '../../scripts/build_crawl_catalog.mjs';
import { catalogueComplete, reconciledCounts, filterInstruments, unpack } from '../public/instruments.js';
import { instrumentPage, instrumentReader } from '../src/instruments.ts';
import { shortDate } from '../public/format.js';

const root = new URL('../public/', import.meta.url);
// Every FRL response is an offline fixture, independently of local acquisition state.
const fixture = {schema:1,generated_at:'2026-10-09T00:00:00Z',downloaded_at:'2026-10-09T11:00:00Z',metadata_coverage:{expanded_titles:1,missing_expansion_ids:[]},scope:"collection eq 'LegislativeInstrument' and isInForce eq true",count:1,odata_count:1,metadata_only:true,titles:[{id:'F2026L00001',name:'Exemption for Jane Citizen',collection:'LegislativeInstrument',isInForce:true,status:'InForce',subCollection:'Rules',isPrincipal:true,makingDate:'2026-01-02T00:00:00',asMadeRegisteredAt:'2026-01-03T00:00:00',administeringDepartments:[{name:'Example department',portfolio:'Finance'}],sourceObjectShapes:[{s:2},{o:1,v:[3]},{source:{opax:"source value"}}],versions:[{registerId:'F2026L00001',isCurrent:true,isLatest:true,start:'2026-01-10T00:00:00',registeredAt:'2026-01-03T00:00:00',compilationNumber:'0'}],statusHistory:[],statusPossibleFuture:[]}]};
const exportFixture = snapshot => JSON.parse(execFileSync('python3',['-c',"import json,sys; from scripts.export_instruments import plan_export; p,m=plan_export(json.load(sys.stdin)); print(json.dumps({k:v.decode() for k,v in p.items()}))"],{cwd:new URL('../../',import.meta.url).pathname,input:JSON.stringify(snapshot),encoding:'utf8'}));
const fixtureFiles = exportFixture(fixture);
const json = p => JSON.parse(fixtureFiles[p.replace(/^\/?instruments\//,'')]);
const manifest = json('instruments/manifest.json');
const index = json('instruments/index.json');
const read = async p => p.startsWith('/instruments/') ? json(p) : JSON.parse(readFileSync(new URL(p.slice(1),root),'utf8'));
const block = (title, text, links='') => `<section id="prerender"><h1>${title.replaceAll('&','&amp;').replaceAll('<','&lt;')}</h1><p>${text}</p>${links}</section>`;

test('FRL loader stubbed HTTP paging, count reconciliation, resume, shrink and export guards', () => {
  const output = execFileSync('python3', [new URL('./frl_loader_test.py', import.meta.url).pathname], {encoding:'utf8', stdio:['ignore','pipe','pipe']});
  assert.match(output,/unique expanded titles/);
});

test('instrument export stays within file/byte budget and reconciles every unique source id', () => {
  const files = Object.keys(fixtureFiles);
  const ready=json('instruments/ready.json');
  assert.deepEqual(ready,{complete:true,count:manifest.count,exported:manifest.exported,unresolved_gap:0,gap_pages:[],count_start:manifest.count_start,count_end:manifest.count_end,drift:manifest.drift,tail_sweep:manifest.tail_sweep,export_date:manifest.generated_at.slice(0,10)});
  assert.ok(Buffer.byteLength(fixtureFiles['ready.json'])<1024);
  assert.equal(manifest.count, manifest.odata_count);
  assert.equal(index.records.length, manifest.count);
  const ids = new Set();
  for (const [i,c] of manifest.chunks.entries()) {
    const packed = json(c.path).records;
    assert.equal(packed.length,c.count);
    for (const value of packed) {
      const record=unpack(value,manifest.schemas,manifest.strings); const r=record.source;
      assert.ok(!ids.has(r.id));ids.add(r.id);
      assert.equal(manifest.lookup[r.id],i);
      assert.equal(record.opax.canonical_url,`https://www.legislation.gov.au/${r.id}/latest`);
      assert.equal(r.isInForce,true);assert.equal(r.collection,'LegislativeInstrument');
      assert.ok((r.versions || []).length <= 1);
      assert.ok(!('summary' in r));assert.ok(!('person_id' in r));
    }
  }
  assert.equal(ids.size,manifest.count);
  assert.equal(manifest.attribution.licence_url,'https://creativecommons.org/licenses/by/4.0/');
  assert.match(manifest.attribution.dated,/Based on content from the Federal Register of Legislation at \d+ \w+ \d{4}/);
});

test('drift and tail evidence must be complete before catalogue discovery', () => {
  assert.equal(reconciledCounts(manifest),true);
  for(const bad of [{...manifest,drift:51},{...manifest,count_end:2},
    {...manifest,tail_sweep:{...manifest.tail_sweep,complete:false}},
    {...manifest,tail_sweep:{...manifest.tail_sweep,requests:301}},
    {...manifest,tail_sweep:{complete:true}}]) assert.equal(catalogueComplete(bad),false);
  // The source can remove an id during acquisition; the requested lower bound
  // permits complete source-returned rows above the final live count.
  assert.equal(reconciledCounts({...manifest,count_start:2,drift:-1,exported:2}),true);
  assert.equal(reconciledCounts({...manifest,exported:0}),false);
});

test('directory filters title, portfolio, type, commencement year and status without person rows', async () => {
  const fixtures=[['F2026L00001','Jane Citizen exemption',['Finance'],'Principal',null,'InForce',0],['F2026L00002','Transport rules',['Transport'],'Rules','2027-01-01','InForce',0]];
  for (const [query,id] of [['q=jane','F2026L00001'],['portfolio=Transport','F2026L00002'],['type=Rules','F2026L00002'],['year=unknown','F2026L00001'],['year=2027','F2026L00002']]) assert.deepEqual(filterInstruments(fixtures,new URLSearchParams(query)).map(r=>r[0]),[id]);
  assert.equal(filterInstruments(fixtures,new URLSearchParams('status=Repealed')).length,0);
  const result=await instrumentPage(null,new URL('https://opax.com.au/instruments'),read,block);
  assert.equal(result.status,200);assert.match(result.prerender,/id="prerender"/);
  assert.match(result.description,/listed as in force on 9 Oct 2026/);
  assert.ok(result.prerender.includes(result.description));
  for(const label of ['Title','Portfolio','Type','Registered','Status']) assert.ok(result.prerender.includes(label));
  assert.match(result.prerender,/Federal Register of Legislation/);assert.match(result.prerender,/CC BY 4.0/);
  assert.doesNotMatch(result.prerender,/\/subject\/person\//);
});

test('detail links preserve exact table filters for every portfolio, including line breaks in a name', async () => {
  const transport = 'Infrastructure, Transport, \nCommunications and the Arts';
  const source = {...fixture.titles[0], administeringDepartments:[
    {name:'A',portfolio:transport}, {name:'B',portfolio:'Finance'}, {name:'C',portfolio:'Finance'}, {name:'D',portfolio:null},
  ]};
  const other = {...fixture.titles[0],id:'F2026L00002',administeringDepartments:[{name:'E',portfolio:'Education'}]};
  const files = exportFixture({...fixture,count:2,odata_count:2,metadata_coverage:{expanded_titles:2,missing_expansion_ids:[]},titles:[source,other]});
  const readSnapshot = async path => JSON.parse(files[path.slice('/instruments/'.length)]);
  const url = new URL('https://opax.com.au/instrument/'+source.id);
  const detail = await instrumentPage(source.id,url,readSnapshot,block);
  const root = JSDOM.fragment(detail.prerender);
  const links = [...root.querySelectorAll('a[href^="/instruments?portfolio="]')];
  assert.deepEqual(links.map(a=>new URL(a.href,url).searchParams.get('portfolio')),[transport,'Finance']);
  assert.deepEqual(links.map(a=>a.textContent),['Infrastructure, Transport, Communications and the Arts portfolio','Finance portfolio']);
  for (const link of links) {
    const directory = await instrumentPage(null,new URL(link.href,url),readSnapshot,block);
    const matches = JSDOM.fragment(directory.prerender).querySelectorAll('a[href^="/instrument/"]');
    assert.deepEqual([...matches].map(a=>a.href),['/instrument/'+source.id]);
  }
  assert.deepEqual(JSON.parse(root.querySelector('pre').textContent),source);
});

test('instrument paging without JavaScript retains the exact portfolio and only the table query', async () => {
  const url = new URL('https://opax.com.au/instruments?portfolio=A%20%0AB&instruments.q=transport&instruments.sort=registered:desc&unrelated=private');
  const pages = async address => {
    let requested;
    const result = await instrumentPage(null,address,read,block,async query=>{
      requested=query;
      return {rows:[],total:51,page:query.page || 1,pageSize:50,facets:{}};
    });
    assert.equal(result.status,200);
    assert.deepEqual(requested.filters.portfolios,['A \nB']);
    assert.equal(requested.q,'transport');
    assert.deepEqual(requested.sort,{key:'registered',dir:'desc'});
    const nav = new JSDOM(result.prerender).window.document.querySelector('noscript nav');
    assert.ok(nav);
    assert.doesNotMatch(nav.outerHTML,/unrelated|private/);
    return nav;
  };
  const first = await pages(url);
  assert.equal(first.querySelector('a[rel="prev"]'),null);
  const next = new URL(first.querySelector('a[rel="next"]').href,url);
  assert.equal(next.searchParams.get('instruments.page'),'2');
  const second = await pages(next);
  assert.equal(second.querySelector('a[rel="next"]'),null);
  const previous = new URL(second.querySelector('a[rel="prev"]').href,url);
  assert.equal(previous.searchParams.has('instruments.page'),false);
  await pages(previous);
});

test('an evidenced bounded plain gap is public only as a small directory note', async () => {
  const records=Array.from({length:2000},(_,i)=>({...fixture.titles[0],id:`F2026L${String(i).padStart(5,'0')}`}));
  const staged={...fixture,titles:records,count:2001,odata_count:2001,exported:2000,unresolved_gap:1,
    gap_pages:[{offset:0,unresolved_gap:1}],metadata_coverage:{expanded_titles:2000,missing_expansion_ids:[]}};
  const files=JSON.parse(execFileSync('python3',['-c',"import json,sys; from scripts.export_instruments import plan_export; p,m=plan_export(json.load(sys.stdin)); print(json.dumps({k:v.decode() for k,v in p.items()}))"],{cwd:new URL('../../',import.meta.url).pathname,input:JSON.stringify(staged),encoding:'utf8',maxBuffer:8*1024*1024}));
  const read=async path=>path.startsWith('/instruments/') ? JSON.parse(files[path.replace('/instruments/','')]) : JSON.parse(readFileSync(new URL(path.slice(1),root),'utf8'));
  const m=await read('/instruments/manifest.json');
  assert.equal(catalogueComplete(m),true); assert.equal(reconciledCounts(m),true);
  const directory=await instrumentPage(null,new URL('https://opax.com.au/instruments'),read,block);
  assert.equal(directory.status,200);assert.match(directory.prerender,/The Register listed 2,001 titles; 1 could not be read from the Register/);
  const detail=await instrumentPage(records[0].id,new URL('https://opax.com.au/instrument/'+records[0].id),read,block);
  assert.equal(detail.status,200); assert.doesNotMatch(detail.prerender,/could not be retrieved|unresolved_gap|gap_pages/);
  const sitemap=instrumentCrawlEntries(m); assert.equal(sitemap.length,2000);
  assert.doesNotMatch(sitemapFiles({instruments:sitemap}).files.map(f=>f.body).join(''),/Citizen|could not be retrieved/);
  for(const bad of [{...m,unresolved_gap:11},{...m,gap_pages:[]},{...m,exported:1999},{...m,metadata_coverage:{expanded_titles:1999,missing_expansion_ids:[]}}]) assert.equal(catalogueComplete(bad),false);
});

test('detail has SSR facts, exact date labels, licence and authoritative version, without inferred commencement', async () => {
  const id = index.records[0][0];
  const r = unpack(json(manifest.chunks[manifest.lookup[id]].path).records.find(v => unpack(v,manifest.schemas,manifest.strings).source.id===id),manifest.schemas,manifest.strings).source;
  const result=await instrumentPage(id,new URL('https://opax.com.au/instrument/'+id),read,block);
  assert.equal(result.status,200);assert.match(result.prerender,/id="prerender"/);
  for(const label of ['Registered','Commenced']) assert.ok(result.prerender.includes(`<dt>${label}</dt>`));
  // Status, type and making date are the one meta line under the title, in words and short dates.
  const meta=result.prerender.match(/<\/h1><p>(.*?)<\/p>/)[1];
  assert.match(meta,/^Listed as in force on 9 Oct 2026 · /);assert.doesNotMatch(meta,/InForce|\d{4}-\d{2}-\d{2}/);
  assert.match(result.description,/listed as in force on 9 Oct 2026/);
  assert.match(result.prerender,/<summary>Version<\/summary>.*?9 Oct 2026.*?Current version/s);
  if(r.makingDate) assert.ok(meta.endsWith(`Made ${shortDate(r.makingDate)}`));
  for(const label of ['Made','Status','Type']) assert.ok(!result.prerender.includes(`<dt>${label}</dt>`),label);
  assert.doesNotMatch(result.prerender,/Not supplied|<footer|fineprint|instrument-attribution/);
  assert.ok(result.prerender.includes(r.name.replaceAll('&','&amp;').replaceAll('<','&lt;')));
  assert.match(result.prerender,/Authoritative text on the Federal Register of Legislation ↗/);
  assert.ok(result.prerender.includes('https://www.legislation.gov.au/'+id+'/'));
  assert.match(result.prerender,/https:\/\/creativecommons.org\/licenses\/by\/4.0\//);
  assert.match(result.prerender,/OPAX shows metadata only/);
  assert.doesNotMatch(result.prerender,/\/subject\/person\//);
  if(!r.commencementDate) assert.match(result.prerender,/<dt>Commenced<\/dt><dd>Date unavailable in this metadata<\/dd>/);
  assert.equal((result.prerender.match(/class="ui-pop ui-source"/g)||[]).length,1);
});

test('instrument notes date possible changes and amendment flags without changing the listed status', async t => {
  // Melbourne has just reached 1 December. The later possibility must stay out of the visible warning.
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-30T13:05:00Z') });
  const source = {...fixture.titles[0], hasCommencedUnincorporatedAmendments:true, statusPossibleFuture:[
    {status:'Ceased',start:'2026-11-09T00:00:00'}, {status:'Repealed',start:'2026-12-01T00:00:00'},
    {status:'Repealed',start:'2026-12-01T00:00:00'}, {status:'Repealed',start:'2026-12-02T00:00:00'},
    {status:'Ceased',start:'2026-10-09T00:00:00'}, {status:'Ceased',start:'2026-11-31T00:00:00'},
    {status:'Other',start:'2026-11-13T00:00:00'}, {status:'Ceased',start:null},
  ]};
  const files = exportFixture({...fixture,titles:[source]});
  const readSnapshot = async path => JSON.parse(files[path.slice('/instruments/'.length)]);
  const url = new URL('https://opax.com.au/instrument/'+source.id);
  const page = await instrumentPage(source.id,url,readSnapshot,block);
  assert.equal(page.status,200);
  assert.match(page.description,/listed as in force on 9 Oct 2026/);
  const root = JSDOM.fragment(page.prerender);
  assert.match(root.querySelector('h1 + p').textContent,/^Listed as in force on 9 Oct 2026/);
  assert.deepEqual([...root.querySelectorAll('.instrument-content > p:not(.instrument-out)')].map(p=>p.textContent),[
    'The 9 Oct 2026 snapshot lists 9 Nov 2026 as a possible cessation date. It does not confirm a change in status.',
    'The 9 Oct 2026 snapshot lists 1 Dec 2026 as a possible repeal date. It does not confirm a change in status.',
    'The 9 Oct 2026 snapshot flagged amendments that had taken effect but had yet to be incorporated into the text.',
  ]);
  assert.equal(root.querySelector('.instrument-out a').href,'https://www.legislation.gov.au/'+source.id+'/latest');
  assert.deepEqual(JSON.parse(root.querySelector('pre').textContent).statusPossibleFuture,source.statusPossibleFuture);

  const plain = await instrumentPage(source.id,url,read,block);
  assert.equal(plain.status,200);
  assert.doesNotMatch(plain.prerender,/possible (cessation|repeal) date|flagged amendments/);
});

test('possible changes cite the Register’s provisions while leaving legal status unconfirmed', async t => {
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-30T13:05:00Z')});
  const title = {titleId:'F2026L00002',name:'Example Rules <em>2026</em>',provisions:'sch 2'};
  const ref = {affect:'Repeal',affectedByTitle:title,markdown:'[unsafe](https://example.org/)'};
  const source = {...fixture.titles[0],statusPossibleFuture:[
    {status:'Repealed',start:'2026-11-01T00:00:00',reasons:[ref,ref]},
    {status:'Ceased',start:'2026-11-02T00:00:00',reasons:[
      {affect:'Cease',affectedByTitle:{titleId:fixture.titles[0].id,provisions:'s 3'}},
    ]},
    {status:'Repealed',start:'2026-12-31T00:00:00',reasons:[
      {...ref,affectedByTitle:{titleId:'C2026A00001',name:'Example Act 2026',provisions:'partial'}},
    ]},
    {status:'Repealed',start:'2027-01-01T00:00:00',reasons:[ref]},
  ]};
  const files = exportFixture({...fixture,titles:[source]});
  const url = new URL('https://opax.com.au/instrument/'+source.id);
  const page = await instrumentPage(source.id,url,async path=>JSON.parse(files[path.slice('/instruments/'.length)]),block);
  const root = JSDOM.fragment(page.prerender);
  const notes = [...root.querySelectorAll('.instrument-content > p:not(.instrument-out)')];
  assert.equal(notes.length,3);
  assert.equal(notes[0].querySelectorAll('a').length,1);
  assert.equal(notes[0].querySelector('a').href,'https://www.legislation.gov.au/F2026L00002/latest');
  assert.equal(notes[0].querySelector('a').textContent,title.name);
  assert.match(notes[0].textContent,/sch 2/);
  assert.doesNotMatch(notes[0].innerHTML,/<em>|unsafe/);
  assert.match(notes[1].textContent,/s 3 of this instrument/);
  assert.equal(notes[1].querySelector('a'),null);
  assert.equal(notes[2].querySelector('a').href,'https://www.legislation.gov.au/C2026A00001/latest');
  assert.match(notes[2].textContent,/31 Dec 2026.*“partial”/);
  for(const note of notes) assert.match(note.textContent,/9 Oct 2026 snapshot.*does not confirm a change in status/);
  assert.match(root.querySelector('h1 + p').textContent,/^Listed as in force on 9 Oct 2026/);
  assert.equal(root.querySelector('.instrument-out a').href,'https://www.legislation.gov.au/'+source.id+'/latest');
  assert.deepEqual(JSON.parse(root.querySelector('pre').textContent).statusPossibleFuture,source.statusPossibleFuture);
});

test('unrelated or malformed reasons cannot add a citation or suppress a possible change', async t => {
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-10-10T00:00:00Z')});
  const title = {titleId:'C2004A01224',name:'Example Act',provisions:'s 1'};
  const source = {...fixture.titles[0],statusPossibleFuture:[
    {status:'Repealed',start:'2026-10-10T00:00:00',reasons:[
      {affect:'ChangeDate',affectedByTitle:title}, {affect:'Cease',affectedByTitle:title},
      {affect:'Repeal',affectedByTitle:{...title,titleId:'F2026L00001/extra'}},
      {affect:'Repeal',affectedByTitle:title,amendedByTitle:title},
      {affect:'Repeal',affectedByTitle:null,markdown:'[unsafe](javascript:alert(1))'},
    ]},
  ]};
  const files = exportFixture({...fixture,titles:[source]});
  const url = new URL('https://opax.com.au/instrument/'+source.id);
  const page = await instrumentPage(source.id,url,async path=>JSON.parse(files[path.slice('/instruments/'.length)]),block);
  const note = JSDOM.fragment(page.prerender).querySelector('.instrument-content > p:not(.instrument-out)');
  assert.equal(note.textContent,'The 9 Oct 2026 snapshot lists 10 Oct 2026 as a possible repeal date. It does not confirm a change in status.');
  assert.equal(note.querySelector('a'),null);
});

test('instruments sitemap contains ids only and its type count/lastmod equal the export', () => {
  const rows=instrumentCrawlEntries(manifest);
  const result=sitemapFiles({instruments:rows});
  assert.equal(rows.length,manifest.count);
  assert.equal(result.files.reduce((n,f)=>n+f.count,0),manifest.count);
  for(const f of result.files){
    assert.equal(f.lastmod,manifest.generated_at.slice(0,10));
    assert.ok([...f.body.matchAll(/<loc>(.*?)<\/loc>/g)].every(([,url])=>/^https:\/\/opax.com.au\/instrument\/[CF]\d{4}[A-Z]\d{5}$/.test(url)));
    assert.doesNotMatch(f.body,/<(?:name|title)>/);
  }
  const groups={static:[]}; addInstrumentDiscovery(groups,manifest);
  assert.equal(sitemapFiles(groups).counts.instruments,manifest.count);

});

test('missing instrument links recover only a well-formed register ID and the directory can find it', async () => {
  const stale = new URL('https://opax.com.au/instrument/f2026l00001?email=private');
  const missing = await instrumentPage('f2026l00001',stale,read,block);
  assert.equal(missing.status,404);
  const anchor = JSDOM.fragment(missing.prerender).querySelector('a');
  assert.equal(anchor.getAttribute('href'),'/instruments?instruments.q=F2026L00001');
  assert.doesNotMatch(missing.prerender,/private/);
  const page = await instrumentPage(null,new URL(anchor.getAttribute('href'),stale),read,block);
  assert.match(page.prerender,/href="\/instrument\/F2026L00001"/);
  for(const id of ['null','F2026L00001?private','private@example.com','<script>private</script>']){
    const unsafe = await instrumentPage(id,stale,read,block);
    assert.doesNotMatch(unsafe.prerender,/private|instruments\.q|legislation\.gov\.au/);
    assert.match(unsafe.prerender,/href="\/instruments"/);
  }
});

test('an ID outside the snapshot offers a Register lookup without assigning a status or repeating an empty search', async () => {
  // F2026L01803 was registered on 24 December, after the fixture snapshot. F9999L99999 is unverified.
  for (const id of ['F2026L01803','f2026l01803','F9999L99999']) {
    const code = id.toUpperCase();
    const url = new URL('https://opax.com.au/instrument/'+id+'?unrelated=private');
    const result = await instrumentPage(id,url,read,block);
    assert.equal(result.status,404);
    const root = JSDOM.fragment(result.prerender);
    assert.match(root.textContent,/9 Oct 2026 snapshot/);
    assert.match(root.textContent,/listed as in force on that date/);
    assert.doesNotMatch(result.prerender,/private|instruments\.q|repealed|ceased|registered after/i);
    const links = [...root.querySelectorAll('a')];
    assert.deepEqual(links.map(a=>a.href),['https://www.legislation.gov.au/'+code+'/latest','/instruments']);
    assert.ok(links[0].textContent.includes(code));
    assert.match(links[0].textContent,/Federal Register of Legislation/);
  }
});

test('null/unknown ids return noindex 404 through the actual Worker and no paid binding is used', async () => {
  const compiled=await build({entryPoints:[new URL('../src/index.ts',import.meta.url).pathname],bundle:true,platform:'browser',format:'esm',write:false,external:['node:*'],plugins:[{name:'omit-renderer',setup(b){b.onResolve({filter:/^\.\/og-render$/},()=>({path:'renderer',namespace:'instrument-test'}));b.onLoad({filter:/.*/,namespace:'instrument-test'},()=>({contents:'export const renderOgPng=async()=>null;export const renderOgJpeg=renderOgPng;export const renderStoryJpeg=renderOgPng;',loader:'js'}));}}]});
  const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
  const missing=await instrumentPage(null,new URL('https://opax.com.au/instrument/null'),read,block);assert.equal(missing.status,404);
  globalThis.HTMLRewriter=(await import('./helpers/worker-fetch.mjs')).HTMLRewriter;
  const paths=[];
  const env={COMMUNITY_ORIGIN:'https://opax.com.au',ASSETS:{async fetch(req){const p=new URL(req.url).pathname;paths.push(p);try{return new Response(p.startsWith('/instruments/') ? fixtureFiles[p.slice('/instruments/'.length)] : readFileSync(new URL(p==='/'?'index.html':p.slice(1),root)))}catch{return new Response('Not found',{status:404})}}}};
  for(const id of ['null','NULL','%6Eull','undefined','unknown','F9999L99999','F2026L01803','']) {
    const res=await worker.fetch(new Request('https://opax.com.au/instrument/'+id),env,{});
    assert.equal(res.status,404,id);assert.equal(res.headers.get('x-robots-tag'),'noindex');
    const doc=new JSDOM(await res.text()).window.document;
    assert.equal(doc.querySelector('link[rel="canonical"],meta[property="og:url"]'),null);
    if (id==='F2026L01803' || id==='F9999L99999') assert.equal(doc.querySelector('meta[name="robots"]')?.content,'noindex',id);
  }
  for(const path of ['/instruments','/instrument/'+index.records[0][0]]){
    const res=await worker.fetch(new Request('https://opax.com.au'+path),env,{});assert.equal(res.status,200);
    const doc=new JSDOM(await res.text()).window.document;
    assert.equal(doc.querySelector('link[rel="canonical"]').href,'https://opax.com.au'+path);
  }
  assert.ok(paths.every(p=>p==='/'||/^\/(?:instruments|graph|suppliers|grants)\//.test(p)||p==='/suppliers.json'||p==='/table-private-identities.json'));
  for(const m of [null,{...manifest,complete:false}]) {
    const missingEnv={...env,ASSETS:{async fetch(req){const p=new URL(req.url).pathname;
      if(p==='/')return new Response(readFileSync(new URL('index.html',root)));
      return m && p==='/instruments/manifest.json'?new Response(JSON.stringify(m)):new Response('missing',{status:404});
    }}};
    for(const path of ['/instruments','/instrument/F2026L00001']) {
      const res=await worker.fetch(new Request('https://opax.com.au'+path),missingEnv,{});
      assert.equal(res.status,404,path);assert.equal(res.headers.get('x-robots-tag'),'noindex');
    }
  }
});


test('missing or incomplete catalogue gives directory and valid-id detail 404', async () => {
  for (const read of [async () => { throw new Error('asset 404') }, async () => ({...manifest,complete:false})]) {
    for (const [id,path] of [[null,'/instruments'],['F2026L00001','/instrument/F2026L00001']]) {
      const result=await instrumentPage(id,new URL('https://opax.com.au'+path),read,block);
      assert.equal(result.status,404); assert.match(result.prerender,/temporarily unavailable/);
      assert.match(result.prerender,/Federal Register of Legislation/);
      assert.doesNotMatch(result.prerender,/snapshot|instruments\.q/);
      assert.doesNotMatch(result.prerender,/\/subject\/person\//);
    }
  }
  for(const missing of [manifest.index_url,manifest.chunks[0].path]) {
    const result=await instrumentPage(missing===manifest.index_url?null:'F2026L00001',new URL('https://opax.com.au/instruments'),async path=>{
      if(path===missing)throw new Error('asset 404');return json(path);
    },block); assert.equal(result.status,404);
  }
});

test('a missing chunk record is a read failure rather than evidence the ID was absent from the snapshot', async () => {
  const id = fixture.titles[0].id;
  const result = await instrumentPage(id,new URL('https://opax.com.au/instrument/'+id),
    async path => path===manifest.chunks[0].path ? {records:[]} : read(path),block);
  assert.equal(result.status,404);
  assert.match(result.prerender,/temporarily unavailable/);
  assert.doesNotMatch(result.prerender,/not found|snapshot|instruments\.q/i);
  assert.equal(JSDOM.fragment(result.prerender).querySelector('a').href,'https://www.legislation.gov.au/'+id+'/latest');
});

test('missing and incomplete catalogues omit sitemap type and llms discovery', () => {
  const corpus={version:'fixture',expected_resources:0,sources:[]};
  const grants={federal:{meta:{generated:'2026-10-09',coverage:'fixture'}},qld:{meta:{generated:'2026-10-09',coverage:'fixture'}}};
  for(const m of [null,{}, {...manifest,complete:false}, {...manifest,metadata_coverage:{expanded_titles:0,missing_expansion_ids:['F2026L00001']}}]) {
    const groups={static:[]}; addInstrumentDiscovery(groups,m);
    assert.equal('instruments' in groups,false);
    assert.equal('instruments' in sitemapFiles(groups).counts,false);
    assert.deepEqual(instrumentCrawlEntries(m),[]);
    assert.doesNotMatch(llmsText(corpus,grants,m),/\/instruments|\/instrument\//);
    assert.equal(catalogueComplete(m),false);
  }
  assert.match(llmsText(corpus,grants,manifest),/https:\/\/opax.com.au\/instruments/);
});

test('navigation reads only the tiny readiness flag and reveals the link only when the catalogue is ready', async () => {
  const source=readFileSync(new URL('navigation.js',root),'utf8');
  const ready=json('instruments/ready.json');
  for(const m of [null,{...ready,complete:false},{...ready,complete:'true'},{...ready,unresolved_gap:11},
    {...ready,drift:51},{...ready,tail_sweep:{...ready.tail_sweep,complete:false}},ready]) {
    const dom=new JSDOM('<header class="site-header"><nav id="primary-nav"><ul class="nav-list"></ul></nav></header><dialog id="nav-drawer"><nav class="sheet-nav"></nav></dialog><footer><nav id="footer-index"></nav></footer>',{url:'https://opax.test/bills',runScripts:'outside-only'});
    const {window}=dom;
    const requested=[];
    window.fetch=async path=>{requested.push(path);return {ok:m!==null,json:async()=>m}};
    window.matchMedia=()=>({matches:false,addEventListener(){}});
    window.eval(source);
    const links=()=>[...window.document.querySelectorAll('a[href="/instruments"]')];
    // Drawn menus carry no address for the catalogue until its flag passes.
    assert.equal(links().length,0);
    await window.OpaxNavigation.instrumentsReady;
    assert.deepEqual(requested,['/instruments/ready.json']);
    // Revealed in place: the menu bar's panel, the sheet and the footer index.
    assert.equal(links().length,m===ready?3:0);
    assert.ok(links().every(a=>a.closest('li').hidden===false));
    assert.equal(window.document.querySelectorAll('[data-gate-slot="instruments"]').length,m===ready?0:3);
    assert.ok(window.document.querySelector('#primary-nav [data-nav-trigger="parliament"]'),'the menus were drawn and kept');
    window.close();
  }
});

test('every shipped HTML file has no static instruments href before catalogue availability', () => {
  for(const file of readdirSync(root,{recursive:true}).filter(f=>f.endsWith('.html'))) assert.doesNotMatch(readFileSync(new URL(file,root),'utf8'),/\bhref\s*=\s*["']\/instruments\/?["']/i,file);
});

test('parsed catalogue is reused per isolate and failed reads can recover', async () => {
  const calls=[];
  const registered=Object.fromEntries(fixture.titles.map(row=>[row.id,row.asMadeRegisteredAt?.slice(0,10) || null]));
  const assets={async fetch(req){const p=new URL(req.url).pathname;calls.push(p);return p === '/instruments/registered.json' ? Response.json(registered) : new Response(fixtureFiles[p.slice('/instruments/'.length)])}};
  const read=instrumentReader(assets);assert.equal(read,instrumentReader(assets));
  await Promise.all([instrumentPage(null,new URL('https://opax.com.au/instruments'),read,block),instrumentPage(null,new URL('https://opax.com.au/instruments?q=jane'),read,block)]);
  assert.deepEqual(calls.sort(),['/instruments/index.json','/instruments/manifest.json','/instruments/registered.json']);
  let available=false;
  const recovering=instrumentReader({async fetch(){return available?new Response(fixtureFiles['manifest.json']):new Response('',{status:404})}});
  await assert.rejects(recovering('/instruments/manifest.json'));
  available=true; assert.equal((await recovering('/instruments/manifest.json')).count,1);
});

test('source block is verbatim, OPAX fields left out, authoritative link unique and licence accurate', async () => {
  const result=await instrumentPage('F2026L00001',new URL('https://opax.com.au/instrument/F2026L00001'),read,block);
  assert.equal((result.prerender.match(/href="https:\/\/www.legislation.gov.au\/F2026L00001\/latest"/g)||[]).length,1);
  const source=result.prerender.match(/Source metadata<\/summary><div class="ui-disclosure-body"><pre>(.*?)<\/pre>/s)[1];
  assert.doesNotMatch(source,/canonical_url|_opax_metadata|commencementDate/);
  assert.doesNotMatch(result.prerender,/OPAX-derived fields/);
  assert.deepEqual(unpack(json(manifest.chunks[0].path).records[0],manifest.schemas,manifest.strings).source,fixture.titles[0]);
  const licence=readFileSync(new URL('index.html',root),'utf8');
  assert.doesNotMatch(licence,/current\/latest\s+version metadata selected/);
  assert.match(licence,/one API-returned version per title, which may be historical/);
  assert.match(manifest.attribution.dated,/9 October 2026/);
});


test('weekly first-catalogue guard and nightly directory staging use offline git fixtures', () => {
  execFileSync('python3',[new URL('../../scripts/vm/test_frl_refresh.py',import.meta.url).pathname],{stdio:['ignore','pipe','pipe']});
});

test('server catalogue uses the shared page projection with ordinary source-name queries',async()=>{
 const {readFile}=await import('node:fs/promises');
 const manifest=JSON.parse(await readFile(new URL('../public/instruments/manifest.json',import.meta.url),'utf8')),calls=[];
 const read=async path=>{assert.equal(path,'/instruments/manifest.json','native SSR reads catalogue metadata only');return manifest;};
 const projected={rows:[{id:'F2026L99999',title:'Fixture airport instrument',type:'Principal',portfolios:['Health'],status:'InForce',registered:'2026-01-01',year:2026}],total:51,page:1,pageSize:50,facets:{year:{min:2026,max:2026}}};
 const native=async query=>{calls.push(query);return projected;},block=(heading,sentence)=>'<h1>'+heading+'</h1><p>'+sentence+'</p>';
 const result=await instrumentPage(null,new URL('https://local.invalid/instruments?q=airport&year=2026'),read,block,native);
 assert.equal(result.status,200);assert.equal(result.noindex,true);assert.equal(calls.length,1);assert.equal(calls[0].q,'airport');assert.deepEqual(calls[0].filters.year,{min:2026,max:2026});assert.ok(result.prerender.includes('of 51'));
 const name='EXAMPLE, ALEX';await instrumentPage(null,new URL('https://local.invalid/instruments?'+new URLSearchParams({q:name})),read,block,native);
 assert.equal(calls.length,2);assert.equal(calls[1].q,name);
});
