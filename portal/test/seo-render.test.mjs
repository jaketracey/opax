import {tableDatabase} from './table-d1-harness.mjs';
import {tableApi} from '../src/table-api.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {build} from 'esbuild';
import {isOrganisationDonor} from "../public/donor-entity.js";
import {divisionPlain} from '../public/division-markdown.js';
import {shortMoney} from '../public/format.js';
import {renderBillAnswer as rawBillAnswer,renderPersonAnswer,partyLine,escapeHtml,safeHref,internalLinkCount,associationCaveat,crumbsHTML,answerBlock} from '../src/seo-content.ts';
// Visible text for assertions: strip tags until none remain (a single pass can leave a rebuilt tag).
const stripTags = html => { let prev; do { prev = html; html = html.replace(/<[^<>]*>/g, ''); } while (html !== prev); return html; };
const renderBillAnswer = (bill, people, slugs, related = [], query = {}) => rawBillAnswer(bill, people, slugs, related, query);
const pub=new URL('../public/',import.meta.url);
const parsedAssets=new Map();
const read=async path=>{if(!parsedAssets.has(path)) parsedAssets.set(path,JSON.parse(readFileSync(new URL(path.slice(1),pub),'utf8')));return parsedAssets.get(path);};
// Exercise the real Worker dispatch/render/meta code with disk-backed ASSETS.
// A minimal HTMLRewriter adapter supplies only the platform transformations it uses.
class Rewriter {
  handlers=[];
  on(selector,handler){this.handlers.push([selector,handler]);return this;}
  transform(response){const handlers=this.handlers;return new Response(new ReadableStream({async start(controller){
    let html=await response.text();
    for(const [selector,handler] of handlers){
      const mutate=(outer,open,inner,close)=>{let attr=open,body=inner,removed=false;const el={getAttribute(name){const m=new RegExp(` ${name}="([^"]*)"`).exec(attr);return m?m[1]:null;},setAttribute(name,value){const re=new RegExp(` ${name}="[^"]*"`);const next=` ${name}="${escapeHtml(value)}"`;attr=re.test(attr)?attr.replace(re,next):attr.replace(/>$/,next+'>');},setInnerContent(value,opts){body=opts?.html?value:escapeHtml(value);},append(value){body+=value;},prepend(value){body=value+body;},remove(){removed=true;}};handler.element(el);return removed?'':attr+body+close;};
      if(selector==='main#main')html=html.replace(/(<main\b[^>]*>)([\s\S]*?)(<\/main>)/,mutate);
      else if(selector==='div#crawl-facts')html=html.replace(/(<div\b[^>]*id="crawl-facts"[^>]*>)([\s\S]*?)(<\/div>)/,mutate);
      else if(selector==='title')html=html.replace(/(<title>)([\s\S]*?)(<\/title>)/,mutate);
      else if(selector==='head')html=html.replace(/(<head>)([\s\S]*?)(<\/head>)/,mutate);
      else if(selector==='body')html=html.replace(/(<body\b[^>]*>)([\s\S]*?)(<\/body>)/,mutate);
      else if(selector==='script[src]')html=html.replace(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>[\s\S]*?<\/script>/g,(outer,src)=>{let removed=false;handler.element({getAttribute:name=>name==='src'?src:null,remove(){removed=true;}});return removed?'':outer;});
      else if(selector==='script#ld-page')html=html.replace(/(<script\b[^>]*id="ld-page"[^>]*>)([\s\S]*?)(<\/script>)/,mutate);
      else{const match=/^(meta|link)\[(name|property|rel)="([^"]+)"\]$/.exec(selector);if(match)html=html.replace(new RegExp(`<${match[1]}\\b[^>]*${match[2]}="${match[3]}"[^>]*>`,'g'),outer=>mutate(outer,outer,'',''));}
    }
    controller.enqueue(new TextEncoder().encode(html));controller.close();
  }}),response);}
}
const compiled=await build({entryPoints:[new URL('../src/index.ts',import.meta.url).pathname],bundle:true,platform:'browser',format:'esm',write:false,external:['node:*'],plugins:[{name:'omit-images',setup(b){b.onResolve({filter:/^\.\/og-render$/},()=>({path:'images',namespace:'seo-test'}));b.onLoad({filter:/.*/,namespace:'seo-test'},()=>({contents:'export const renderOgPng=()=>{};export const renderOgJpeg=()=>{};',loader:'js'}));}}]});
globalThis.HTMLRewriter=Rewriter;
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const origin='https://opax.com.au';
const env={COMMUNITY_ORIGIN:origin,ASSETS:{async fetch(req){const path=new URL(req.url).pathname;const file=new URL(path==='/'?'index.html':path==='/home'?'home.html':path==='/community'?'community.html':path.slice(1),pub);if(!existsSync(file)) return new Response('Missing',{status:404}); const response=new Response(readFileSync(file),{headers:{'content-type':path.endsWith('.json')?'application/json':'text/html'}}); if(path.endsWith('.json')) response.json=()=>read(path); return response;}}};
// Topics now render their existing cached counts and speech window on the server.
const topicCache=new Map();
globalThis.caches={default:{async match(request){return topicCache.get(request.url)?.clone()},async put(request,response){topicCache.set(request.url,response.clone())}}};
await (await import('./server-html-cache.mjs')).seedTopicCache(env,caches.default);
caches.default.put=async()=>{};
async function get(path){const r=await worker.fetch(new Request(origin+path),env,{waitUntil(){}});assert.equal(r.status,200,path);return r.text();}
test('all 24 audited grant source IDs and nine long file keys serve their own program facts', async () => {
  const audit=JSON.parse(readFileSync(new URL('fixtures/portal-facts.json',import.meta.url)));
  assert.equal(audit.programs.length,24);
  assert.equal(audit.programs.filter(p=>p.key.length>80).length,9);
  for(const row of audit.programs) for(const id of [row.id,row.key]) {
    const html=await get('/money/grants?'+new URLSearchParams({jur:'federal',program:id}));
    const total=shortMoney(row.total);
    assert.ok(stripTags(html).includes(total),`${row.id}: ${total}`);
    assert.ok(stripTags(html).includes(`${row.awards.toLocaleString('en-AU')} published Commonwealth grant awards`),row.id);
    assert.ok(html.includes(`program=${encodeURIComponent(row.id)}`),row.id);
  }
  for(const id of ['GO-unknown-program',audit.programs[0].id+' unknown suffix']) {
    const response=await worker.fetch(new Request(origin+'/money/grants?'+new URLSearchParams({jur:'federal',program:id})),env,{waitUntil(){}});
    assert.equal(response.status,404,id);
    assert.match(await response.text(),/Grant program not found/);
  }
});
test('party router rejects retained malformed sponsor attributes', async () => {
  // A fresh isolate starts with an old snapshot, before the data repair.
  const {default:retainedWorker}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text+'\n// retained sponsor fixture').toString('base64'));
  const retainedEnv={...env,ASSETS:{async fetch(request){
    if(new URL(request.url).pathname==='/bills/index.json') {
      const file=structuredClone(await read('/bills/index.json'));
      for(const [i,party] of ['xx','monarchist','Australia&#39;s Voice'].entries()) file.bills[i].sponsor_party=party;
      return Response.json(file);
    }
    return env.ASSETS.fetch(request);
  }}};
  for(const slug of ['xx','monarchist','australia-39-s-voice']) {
    const response=await retainedWorker.fetch(new Request(origin+'/subject/party/'+slug),retainedEnv,{waitUntil(){}});
    assert.equal(response.status,404,slug);
  }
});
test('grant programme catalogue is parsed once per isolate and an asset failure returns 404 with retry', async () => {
  const audit=JSON.parse(readFileSync(new URL('fixtures/portal-facts.json',import.meta.url)));
  const {default:cachedWorker}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text+'\n// programme catalogue cache').toString('base64'));
  let reads=0,parses=0;
  const cachedEnv={...env,ASSETS:{async fetch(request){
    if(new URL(request.url).pathname==='/graph/grants.federal.json') {
      reads++;
      if(reads===1) return new Response('Unavailable',{status:503});
      const response=await env.ASSETS.fetch(request);
      response.json=async()=>{parses++;return read('/graph/grants.federal.json')};
      return response;
    }
    return env.ASSETS.fetch(request);
  }}};
  const request=id=>cachedWorker.fetch(new Request(origin+'/money/grants?'+new URLSearchParams({jur:'federal',program:id})),cachedEnv,{waitUntil(){}});
  assert.equal((await request(audit.programs[0].id)).status,404);
  for(const row of audit.programs) assert.equal((await request(row.id)).status,200,row.id);
  assert.equal(reads,2);
  assert.equal(parses,1);
});
test('bill server tables use reconciled embedded tallies even when every standalone file is unavailable', async () => {
  const audit=JSON.parse(readFileSync(new URL('fixtures/portal-facts.json',import.meta.url)));
  const {default:embeddedWorker}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text+'\n// embedded division fixture').toString('base64'));
  let standaloneReads=0;
  const embeddedEnv={...env,ASSETS:{async fetch(request){
    const path=new URL(request.url).pathname;
    if(path.startsWith('/divisions/division-')) {
      standaloneReads++;
      return new Response('Unavailable',{status:404});
    }
    return env.ASSETS.fetch(request);
  }}};
  for(const bill of new Set(['au-federal-r5626',...audit.divisions.map(row=>row.bill)])) {
    const response=await embeddedWorker.fetch(new Request(origin+'/bill/'+bill),embeddedEnv,{waitUntil(){}});
    assert.equal(response.status,200);
    const html=await response.text();
    assert.doesNotMatch(html,/>999</);
    let matched=0;
    for(const expected of audit.divisions.filter(row=>row.bill===bill)) {
      const row=[...html.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/g)].map(m=>m[0]).find(row=>row.includes(`href="/doc/division-${expected.key}"`));
      // The table folds repeated questions; every displayed tally must agree.
      if(!row) continue;
      matched++;
      for(const [field,label] of [['ayes','Ayes'],['noes','Noes']]) assert.ok(row.includes(`data-value="${expected[field]}"`) || row.includes(`>${expected[field]}</span>`),`${expected.key}/${label}`);
    }
    if(bill!=='au-federal-r5626') assert.ok(matched>0,bill);
  }
  assert.equal(standaloneReads,0);
});
test('About, coverage and Methods routes render new collections from the canonical panels', async () => {
  for (const path of ['/about','/stats','/methods']) {
    const html = await get(path);
    assert.match(html, new RegExp(`data-panel-copy="${path.slice(1)}"`), path);
    for (const phrase of ['annual report', 'hearing transcript', 'integrity']) assert.ok(html.toLowerCase().includes(phrase), `${path}: ${phrase}`);
    if (path !== '/methods') assert.match(html, /href="\/official-reports/, path);
    if (path === '/stats') {
      const {coverageCollections} = await import('../../scripts/build_coverage.mjs');
      for (const row of coverageCollections()) {
        const entry = html.split(`<tr data-coverage="${row.id}"`)[1]?.split('</tr>')[0];
        assert.ok(entry?.includes(`data-count="${row.count}"`), row.id);
      }
    }
  }
});
test('official report page and API share the schema 1 record, independent of research report gates', async () => {
  const slug='royal-commission-cth-robodebt';
  const data=await read('/report-records/'+slug+'.json');
  for(const currentEnv of [env,{...env,REPORTS_ENABLED:'false',STAGING_API:{fetch(){throw Error('report records must use local assets');}}}]) {
    const api=await worker.fetch(new Request(origin+'/api/report/'+slug),currentEnv,{waitUntil(){}});
    assert.equal(api.status,200);assert.match(api.headers.get('content-type'),/application\/json/);
    const body=await api.json();const {transcripts,...rest}=body;assert.deepEqual(rest,data);assert.equal(transcripts.count,47);assert.equal(transcripts.items.length,20);assert.equal(transcripts.next_offset,20);
    const page=await worker.fetch(new Request(origin+'/report/'+slug),currentEnv,{waitUntil(){}});
    assert.equal(page.status,200);
    const html=await page.text();
    assert.match(html,/<h1>Royal Commission into the Robodebt Scheme<\/h1>/);
    assert.match(html,/href="https:\/\/opax.com.au\/report\/royal-commission-cth-robodebt"/);
    assert.match(html,/href="\/api\/report\/royal-commission-cth-robodebt"/);
    assert.doesNotMatch(html,/<script[^>]+src="\/(?:app|spa-entry|spa-shell)\.js/);
    const text=stripTags(html);for(const rec of data.record.recommendations)assert.ok(text.includes(escapeHtml(rec.text)));
  }
});
test('official report roots are public server HTML with clean canonicals, noindex query views and share cards', async () => {
  for(const path of ['/official-reports','/official-reports/royal-commissions','/official-reports/integrity','/official-reports/annual-reports','/official-reports/agency-reports']) {
    for(const query of ['', '?q=zzznomatchingreport', '?page=2']) {
      const response=await worker.fetch(new Request(origin+path+query),{...env,REPORTS_ENABLED:'false'},{waitUntil(){}});
      assert.equal(response.status,200,path+query);const html=await response.text();
      assert.ok(html.includes('href="'+origin+path+'"'));
      assert.equal(/<meta name="robots" content="noindex">/.test(html),Boolean(query));
      assert.match(html,/official-reports.css/);assert.doesNotMatch(html,/data-colour-scheme|href="\/report-records\.css"/);assert.match(html,/og:image[^>]+content="https:\/\/opax.com.au\/og\//);
      assert.doesNotMatch(html,/<script[^>]+src="\/(?:app|spa-entry|spa-shell)\.js/);
      const main=html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)[1];
      assert.doesNotMatch(main,/An association does not prove influence/);
      if(!query) assert.match(main,path==='/official-reports' ? /or-collection/ : /href="\/report\//);
      if(query.startsWith('?q=') && path!=='/official-reports') assert.match(main,/No (?:reports|inquiries) match/);
    }
  }
});
test('official report record breadcrumbs link to the record type root in HTML and schema',async()=>{
  for(const [slug,root,label] of [['royal-commission-cth-robodebt','royal-commissions','Royal commissions'],['annual-report-department-of-defence-2024-25','annual-reports','Annual reports'],['integrity-report-'+(await read('/integrity-reports/index.json')).reports[0].id,'integrity','Integrity reports'],['agency-report-'+(await read('/agency-reports/index.json')).documents[0].id,'agency-reports','Agency reports']]) {
    const html=await get('/report/'+slug);
    const crumbs=html.match(/<nav class="crumbs prerender-crumbs"[\s\S]*?<\/nav>/)[0];
    assert.ok(crumbs.includes('href="/official-reports/'+root+'"'));assert.ok(crumbs.includes(label));assert.doesNotMatch(crumbs,/>Search</);
    assert.ok(html.includes('"name":"'+label+'","item":"'+origin+'/official-reports/'+root+'"') || html.includes(origin+'/official-reports/'+root));
  }
});
test('search-all returns official report rows for web and native API consumers',async()=>{
  const currentEnv={...env,STAGING_API:{fetch:async()=>Response.json({results:[{kind:'speech',slug:'speech-existing',title:'Existing speech',date:'2024-01-01'}],truncated:false})}};
  for(const [query,type,title] of [['robodebt','royal_commission','Royal Commission into the Robodebt Scheme'],['IBAC','integrity_report',null],['Department of Defence','annual_report',null]]){
    const response=await worker.fetch(new Request(origin+'/api/search-all?'+new URLSearchParams({q:query,per:'200'})),currentEnv,{waitUntil(){}});
    assert.equal(response.status,200);const data=await response.json();
    const reports=data.results.filter(r=>r.kind==='report');assert.ok(reports.length,query);
    assert.ok(reports.some(r=>r.report_type===type),query);
    if(title)assert.equal(reports[0].title,title);
    for(const row of reports){assert.match(row.href,/^\/report\//);assert.match(row.kind,/^[a-z][a-z_]*$/);assert.ok(row.citation.url);assert.ok(Object.hasOwn(row,'date'));}
    const speech=data.results.find(r=>r.slug==='speech-existing');
    assert.deepEqual(speech,{kind:'speech',slug:'speech-existing',title:'Existing speech',date:'2024-01-01',score:1/10.5,sort_date:'2024-01-01'});
  }
});
test('report API and page return 404 for missing or malformed records, and API supports HEAD',async()=>{
  for(const prefix of ['/api/report/','/report/'])for(const suffix of ['royal-commission-unknown','%E0%A4%A','integrity-report-a%2Fb']) {
    const response=await worker.fetch(new Request(origin+prefix+suffix),env,{waitUntil(){}});
    assert.equal(response.status,404,prefix+suffix);
  }
  const path='/api/report/royal-commission-cth-robodebt';
  const head=await worker.fetch(new Request(origin+path,{method:'HEAD'}),env,{waitUntil(){}});
  assert.equal(head.status,200);assert.equal(await head.text(),'');
  const post=await worker.fetch(new Request(origin+path,{method:'POST'}),env,{waitUntil(){}});
  assert.equal(post.status,405);assert.equal(post.headers.get('allow'),'GET, HEAD');
});
test('annual, agency and integrity report pages and JSON routes expose the same cited records',async()=>{
  const index=await read('/integrity-reports/index.json');
  const agency=await read('/agency-reports/index.json');
  const slugs=['integrity-report-'+index.reports[0].id,'annual-report-department-of-defence-2024-25','agency-report-'+agency.documents[0].id];
  for(const slug of slugs){
    const response=await worker.fetch(new Request(origin+'/api/report/'+slug),env,{waitUntil(){}});
    assert.equal(response.status,200,slug);const record=await response.json();
    const html=await get('/report/'+slug);
    assert.ok(html.includes(escapeHtml(record.title)));assert.ok(html.includes(escapeHtml(record.body)));
    assert.ok(html.includes(escapeHtml(record.citation.url)));
    assert.ok(html.includes('Record snapshot: <time datetime="'+record.snapshot_at.replace(/^(\d{4})-?(\d{2})-?(\d{2}).*$/,'$1-$2-$3')+'">'),slug);
    assert.equal(record.schema,1);assert.equal(record.kind,'report');
    for(const key of ['record','publisher','caveats','facts','tables','headline','date_basis','year'])assert.ok(Object.hasOwn(record,key),key);
  }
});
test('official report pages carry no generic association caveat',async()=>{
  for(const slug of ['royal-commission-cth-robodebt','annual-report-department-of-defence-2024-25']){
    const html=await get('/report/'+slug);
    assert.ok(html.includes('rr-footer'),slug);assert.ok(!html.includes('An association does not prove influence.'),slug);
  }
});
test('report transcripts API: the app envelope, top level and paged, newest first with stable offsets',async()=>{
  const fetchJson=async(path,status=200)=>{const r=await worker.fetch(new Request(origin+path),env,{waitUntil(){}});assert.equal(r.status,status,path);return r.json();};
  const checkItem=i=>{assert.equal(typeof i.id,'string');assert.match(i.hearing_date,/^\d{4}-\d{2}-\d{2}$/);assert.ok(i.title||i.case);assert.match(i.url,/^https:\/\//);
    if(i.page_url!==undefined)assert.match(i.page_url,/^https:\/\//);assert.equal(typeof i.publisher_redacted,'boolean');assert.ok(Array.isArray(i.notes)&&i.notes.every(n=>typeof n==='string'));
    assert.ok(Array.isArray(i.orders)&&i.orders.every(o=>/^https:\/\//.test(o)));if(i.pages!==undefined)assert.ok(Number.isInteger(i.pages));
    for(const k of Object.keys(i))assert.ok(['id','hearing_date','title','case','pages','url','page_url','publisher_redacted','notes','orders'].includes(k),k);};
  for(const [slug,count,first,last] of [['royal-commission-nsw-healthcare-funding',71,'2023-11-27','2025-02-27'],['royal-commission-cth-robodebt',47,'2022-09-27','2023-03-10']]){
    const top=(await fetchJson('/api/report/'+slug)).transcripts;
    assert.equal(top.count,count);assert.equal(top.first_date,first);assert.equal(top.last_date,last);assert.equal(top.next_offset,20);
    const ids=[];
    for(let offset=0;offset!==null;){const page=await fetchJson(`/api/report/${slug}/transcripts?offset=${offset}`);assert.equal(page.count,count);assert.equal(page.first_date,first);
      page.items.forEach(checkItem);ids.push(...page.items.map(i=>i.id));assert.equal(page.next_offset,page.next_offset===null?null:offset+page.items.length);offset=page.next_offset;}
    assert.equal(ids.length,count);assert.equal(new Set(ids).size,count);
    assert.deepEqual(top.items.map(i=>i.id),ids.slice(0,20));
    const dates=(await fetchJson(`/api/report/${slug}/transcripts?limit=100`)).items.map(i=>i.hearing_date);assert.deepEqual(dates,[...dates].sort().reverse());
    const past=await fetchJson(`/api/report/${slug}/transcripts?offset=500`);assert.equal(past.items.length,0);assert.equal(past.next_offset,null);assert.equal(past.count,count);
  }
  const last=await fetchJson('/api/report/royal-commission-nsw-healthcare-funding/transcripts?offset=60&limit=20');assert.equal(last.items.length,11);assert.equal(last.next_offset,null);
  const vic=(await fetchJson('/api/report/royal-commission-vic-major-infrastructure')).transcripts;assert.ok(vic.items.every(i=>i.notes.some(n=>/may make non-publication orders/.test(n))&&!i.notes.some(n=>/["\u201c\u201d]/.test(n))));
  const ibacIndex=await read('/integrity-reports/reports-vic-ibac.json');const glo=ibacIndex.records.find(r=>r.transcripts);
  const ibac=(await fetchJson('/api/report/integrity-report-'+glo.id)).transcripts;assert.equal(ibac.count,17);assert.equal(ibac.first_date,'2019-02-04');assert.equal(ibac.last_date,'2019-03-01');
  ibac.items.forEach(checkItem);assert.ok(ibac.items.some(i=>i.orders.length&&i.case==='Operation Gloucester'));
  const plainId=(await read('/integrity-reports/index.json')).reports[0].id;
  assert.equal((await fetchJson('/api/report/integrity-report-'+plainId)).transcripts,undefined);
  assert.equal((await fetchJson('/api/report/integrity-report-'+plainId+'/transcripts')).count,0);
  await fetchJson('/api/report/royal-commission-cth-robodebt/transcripts?limit=0',400);await fetchJson('/api/report/royal-commission-cth-robodebt/transcripts?offset=-1',400);
  await fetchJson('/api/report/royal-commission-unknown/transcripts',404);
});
const prerenderBody = html => html.slice(html.indexOf('<section id="prerender"'),html.indexOf('</main>'));
test('documents-only commission: its page, report API, transcripts API, search rows and sitemaps hold no transcript extract',async()=>{
  // The extracts once held are pinned by hash in held-extracts.mjs; see rc-no-extracts.test.mjs for the record and the tools.
  const {SLUG,COMMISSION,heldExtracts,liftedRuns,assertNoExtract,textFields}=await import('./held-extracts.mjs');
  const text=async path=>{const r=await worker.fetch(new Request(origin+path),env,{waitUntil(){}});assert.equal(r.status,200,path);return r.text();};
  const html=await text('/report/'+SLUG);
  assert.deepEqual(heldExtracts(html),[]);assert.deepEqual(heldExtracts(stripTags(html)),[]);assert.deepEqual(liftedRuns(prerenderBody(html)),[]);
  assert.ok(!/<q>|<blockquote|Printed as|Date as printed/.test(prerenderBody(html)),'no quotation block');
  assert.ok(html.includes('The Honourable Chris Kourakis AC SC'));assert.ok(html.includes('final report is due on or before 20 August 2027'));
  const api=JSON.parse(await text('/api/report/'+SLUG));
  assert.deepEqual(heldExtracts(JSON.stringify(api)),[]);assert.deepEqual(liftedRuns(JSON.stringify(api)),[]);assertNoExtract(assert,api.record,'the report API record');
  assert.equal(api.record.use,'documents_only');assert.deepEqual(textFields(api.transcripts),[]);
  const paged=JSON.parse(await text('/api/report/'+SLUG+'/transcripts'));
  assert.equal(paged.count,2);assertNoExtract(assert,paged,'the transcripts API');
  // What the site search and the MCP search_records tool return for this commission.
  for(const q of ['Integrity of Major Public and Civil Infrastructure Construction Projects','Kourakis','non-publication orders']){
    const found=await text('/api/search-all?'+new URLSearchParams({q,kind:'report',per:'50'}));
    assert.deepEqual(heldExtracts(found),[],q);
    for(const row of JSON.parse(found).results.filter(r=>r.slug===SLUG))assert.deepEqual(textFields(row).filter(k=>k!=='/snippet'),[],q);
  }
  assert.ok(JSON.parse(await text('/api/search-all?'+new URLSearchParams({q:'Integrity of Major Public and Civil Infrastructure Construction Projects',kind:'report'}))).results.some(r=>r.slug===SLUG));
  const index=await text('/sitemap.xml');assert.deepEqual(heldExtracts(index),[]);
  let listed=false;
  for(const loc of index.match(/<loc>[^<]+<\/loc>/g).map(l=>new URL(l.slice(5,-6)).pathname).filter(p=>/report|inquir|commission/.test(p))){
    const xml=await text(loc);assert.deepEqual(heldExtracts(xml),[],loc);listed||=xml.includes('/report/'+SLUG);
  }
  assert.ok(listed,'the commission page is in a sitemap');assert.ok(COMMISSION);
});

function checkHtml(html){assert.equal((html.match(/<h1\b/g)||[]).length,1);assert.doesNotMatch(html,/id="panel-ask"|id="panel-privacy"|Ask &amp; search the record/);const graph=JSON.parse(html.match(/<script[^>]*id="ld-page"[^>]*>(.*?)<\/script>/s)[1]);assert.ok(graph['@graph'].some(n=>n['@type']==='BreadcrumbList'));return graph['@graph'];}

test('independents are a parliamentary collection in server HTML and structured data', async () => {
  const html = await get('/subject/party/independent');
  assert.match(html, /<h1>Independents<\/h1>/);
  assert.ok(html.includes('Parliamentarians who sat without a party. Not a party organisation.'));
  assert.doesNotMatch(prerenderBody(html), /its members|<h2>Members<\/h2>/);
  const graph = checkHtml(html);
  assert.ok(graph.some(n => n['@type'] === 'CollectionPage' && n.url === origin + '/subject/party/independent'));
  assert.ok(!graph.some(n => n['@type'] === 'Organization' && /independent/i.test(n.name || '')));
  assert.match(await get('/subject/party/dlp'), /<h1>Democratic Labour Party<\/h1>/);
});

test('mobile voting asset retains schema 1 and the shipped per-person keys',async()=>{
  const data=await read('/votes.json');assert.equal(data._meta.schema,1);
  assert.deepEqual(Object.keys(data._meta).sort(),['content_changed_at','latest_division_date','latest_division_date_by_jurisdiction','schema']);
  const allowed=new Set(['name','party','jurisdiction','house','ayes','noes','divisions_total','years','for','against']);
  for(const [key,person] of Object.entries(data))if(!key.startsWith('_')){assert.ok(person.name);assert.ok(Object.keys(person).every(field=>allowed.has(field)),key);assert.ok(Array.isArray(person.for));assert.ok(Array.isArray(person.against));}
});
test('affected person notice is served before JavaScript and its methods link resolves', async () => {
  const html = await get('/subject/person/anthony-albanese');
  assert.match(html, /814 earlier transcripts record this member alongside other speakers and are not counted here\./);
  assert.doesNotMatch(html, /aren't counted yet/);
  // The note sits with the speeches it qualifies, after the head's party and representation.
  assert.ok(html.indexOf('person-held-back') > html.indexOf('Party and representation'));
  assert.match(html, /href="\/methods#speaker-attribution"/);
  const methods = await get('/methods');
  assert.match(methods, /id="speaker-attribution"/);
  assert.match(methods, /fuller split into individual\s+speaking turns is planned/);
  const unverified = await get('/subject/person/anthony-albanese?attribution=unattributed');
  assert.doesNotMatch(unverified, /person-held-back|earlier transcripts/);
});
test('chair-only and overlapping notices are served before JavaScript', async () => {
  for (const [slug, count] of [['milton-dick', '1,658'], ['john-hogg', '2,418']]) {
    const html = await get(`/subject/person/${slug}`);
    assert.ok(html.includes(`${count} transcripts record this member presiding in the chair. They are kept apart from their own speeches.`));
    assert.doesNotMatch(html, /person-held-back/);
    assert.match(html, /href="\/methods#speaker-attribution"/);
  }
  const both = await get('/subject/person/sue-lines');
  assert.match(both, /11 earlier transcripts record this member alongside other speakers and are not counted here\./);
  assert.match(both, /1,659 transcripts record this member presiding in the chair\. They are kept apart from their own speeches\./);
  const methods = await get('/methods');
  assert.match(methods, /Chair-role transcripts record a member\s+presiding over proceedings/);
  const unverified = await get('/subject/person/sue-lines?attribution=unattributed');
  assert.doesNotMatch(unverified, /person-held-back|person-chair-role/);
});
test('recent-vote answers only use the separate OPAX export and omit an empty vote block',async()=>{
  const p={name:'Example Member',pid:'123',party:'Independent',chambers:['senate'],current:true};
  const rows=Array.from({length:10},(_,i)=>({title:`Recorded question ${i}`,date:'2026-09-01',vote:'aye',division_slug:`division-example-${i}`,source_url:`https://example.test/${i}`}));
  const assets={'/votes.json':{_names:{},'123':{name:p.name,recent:rows,for:[],against:[]}},'/seo/recent-votes.json':{_meta:{schema:1,source:'opax-parli-db',coverage:'recorded'},people:{'123':{name:p.name,recent:rows}}}};
  const readFixture=async path=>{if(path in assets)return assets[path];throw Error('Missing');};
  assert.match((await renderPersonAnswer(p,readFixture,new Map(),undefined,undefined,{})).html,/<caption>Recorded votes<\/caption>/);
  assets['/seo/recent-votes.json']._meta.source='manual-tvfy-sample';
  const empty=(await renderPersonAnswer(p,readFixture,new Map(),undefined,undefined,{})).html;
  assert.doesNotMatch(empty,/Last 10 recorded votes|Latest (?:exported )?bill votes|No per-member votes|Recorded question/);
});
test('raw bill labels its summary machine-written, with stages, sponsor/portfolio, divisions and source links',async()=>{
  const html=await get('/bill/au-federal-r7534');const graph=checkHtml(html);
  const bill=await read('/bills/au-federal-r7534.json');assert.ok(html.includes(escapeHtml(bill.portfolio)));assert.match(html,/<h2>Plain-language summary<\/h2><p><span class="ui-machine-pill"[^>]*>.*?Machine-written/);assert.ok(!html.includes(`<p>${escapeHtml(bill.summary.attribution)}`));assert.ok(html.includes(escapeHtml(bill.summary.sentences[0])));
  // The error notice: once, after the last of the summary's text and before the next block.
  {const NOTICE='<p class="answer-notice">Machine-written summaries can contain errors. Check the original record before relying on one.</p>',from=html.indexOf('<h2>Plain-language summary</h2>'),at=html.indexOf(NOTICE,from),next=html.indexOf('<h2',from+10);
  assert.equal(html.split(NOTICE).length,2);assert.ok(at>from&&at<next,'inside the summary block');
  for(const text of [...bill.summary.sentences,...(bill.summary.changes||[]),bill.summary.affected].filter(Boolean)){const i=html.indexOf(escapeHtml(text),from);assert.ok(i<0||i<at,'summary text, then the line');}}
  assert.match(html,/data-label="Ayes"[^>]*>[\s\S]*?class="dt-value">11<\/span>/);assert.match(html,/data-label="Noes"[^>]*>[\s\S]*?class="dt-value">24<\/span>/);assert.match(html,/href="\/doc\/division-federal-senate-10701"/);assert.ok(graph.some(n=>n['@type']==='Legislation'&&n.legislationIdentifier===bill.key&&n.creativeWorkStatus));
  const sponsored=await get('/bill/au-federal-s1517');assert.match(sponsored,/href="\/subject\/person\/david-pocock"/);
});
test('raw division names and links every recorded member, with question/date/tally/bills',async()=>{
  const html=await get('/doc/division-federal-senate-10701');checkHtml(html);const d=await read('/divisions/division-federal-senate-10701.json');for(const m of d.members)assert.ok(html.includes(escapeHtml(m.name)),m.name);assert.ok(html.includes('ayes 11, noes 24'));assert.match(html,/href="\/bill\/au-federal-r7534"/);assert.match(html,/href="\/subject\/person\/david-pocock"/);assert.ok(html.includes(escapeHtml(d.question)));
  const response=await worker.fetch(new Request(origin+'/api/resource/division-federal-senate-10701'),env,{});const app=await response.json();assert.equal(app.metadata.ayes.length,11);assert.equal(app.metadata.noes.length,24);
});
test('search covers public records and the electorate finder is available without JavaScript', async () => {
  const html = await get('/subject/electorate');
  assert.ok(html.includes('<a href="https://electorate.aec.gov.au/" rel="noreferrer">Find your federal electorate by suburb or postcode at the AEC</a>'));
  const search = await get('/ask?view=search');
  assert.match(search, /<title>Search Australian public records · OPAX<\/title>/);
  assert.ok(search.includes('government contracts and grants'));
});
test('directories expose bounded links and canonical pagination with rel prev/next',async()=>{
  for(const path of ['/subject/person','/subject/party','/subject/electorate','/subject/topic','/bills?page=2']){const html=await get(path);checkHtml(html);const main=html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)[1];assert.match(main,/<nav class="crumbs prerender-crumbs"/);assert.ok((main.replace(/<nav class="crumbs[\s\S]*?<\/nav>/,'').match(/<li>/g)||[]).length<=50);assert.match(main,/href="\/(subject|bill|money\/grants)\//);if(path.includes('page=2')){assert.match(html,/<link rel="prev"/);assert.match(html,/<link rel="next"/);}}
  const first=await get('/bills');const second=await get('/bills?page=2');const rows=(await read('/bills/index.json')).bills;assert.ok(first.includes(`/bill/${rows[0].key}`));assert.ok(!second.includes(`/bill/${rows[0].key}`));assert.ok(second.includes(`/bill/${rows[50].key}`));const last=await get('/bills?page=999999');assert.ok(last.includes(`rel="canonical" href="https://opax.com.au/bills?page=${Math.ceil(rows.length/50)}"`));
});
test('grants server rendering supplies filtered D1 rows, canonical and noindex state', async t=>{
  const rows = Array.from({length: 110}, (_, i) => ({row: {id: `fixture-ssr-award-${i}`, recipient: `fixture-ssr-organisation-${i}`, recipientKind: 'company', agency: 'Fixture agency', program: i % 2 ? 'Fixture filtered program' : 'Fixture other program', jurisdiction: 'federal', amount: 1000 + i, start_date: '2026-01-01', electorate: 'Fixture district'}}));
  const local = await tableDatabase({datasets: {grants: rows}}); env.TABLE_DB = local.db;
  t.after(async () => {delete env.TABLE_DB; await local.close();});
  const first=await get('/money/grants');checkHtml(first);
  assert.match(first, /data-grants-table/);assert.match(first, /<caption>Funding records<\/caption>/);
  assert.equal((first.match(/<tbody\b[^>]*>[\s\S]*?<\/tbody>/)?.[0].match(/<tr\b/g)||[]).length,50);
  const state = new URLSearchParams({'t.page': '2', 't.f.program': '["Fixture filtered program"]'});
  const expected = await (await tableApi(new Request('https://local.invalid/api/table/grants?' + state), {TABLE_DB: local.db})).json();
  assert.equal(expected.total, 55); assert.equal(expected.rows.length, 5);
  const filtered=await get('/money/grants?' + state);
  assert.match(filtered, /rel="canonical" href="https:\/\/opax.com.au\/money\/grants"/);
  assert.match(filtered, /<meta name="robots" content="noindex">/);
  assert.doesNotMatch(filtered, /id="ld-page"|application\/ld\+json/);
  const hydrated = JSON.parse(filtered.match(/<script[^>]*data-dt-page[^>]*>(.*?)<\/script>/s)[1]);
  assert.deepEqual(hydrated.rows.map(r => r.id), expected.rows.map(r => r.id));
  assert.equal(hydrated.total, 55); assert.equal(hydrated.page, 2);
  assert.equal((filtered.match(/<tbody\b[^>]*>[\s\S]*?<\/tbody>/)?.[0].match(/<tr\b/g)||[]).length,5);
});
test('the Worker serves the home page with its one title and no status lines above it',async()=>{
  const html=await get('/');
  assert.equal((html.match(/<h1\b/g)||[]).length,1);
  assert.match(html,/<div class="hp-purpose">\s*<h1 id="hp-title">The daily briefing<\/h1>/);
  assert.doesNotMatch(html,/hp-sitting|hp-most-divided/);
});
test('homepage schema includes website, search, organisation and breadcrumb; stats is a dataset',async()=>{
  const html=await get('/');const graph=JSON.parse(html.match(/<script[^>]*id="ld-page"[^>]*>(.*?)<\/script>/s)[1])['@graph'];for(const type of ['WebSite','Organization','BreadcrumbList'])assert.ok(graph.some(n=>n['@type']===type));assert.equal(graph.find(n=>n['@type']==='WebSite').potentialAction.target,origin+'/ask?view=search&q={search_term_string}');assert.ok(checkHtml(await get('/stats')).some(n=>n['@type']==='Dataset'));
});
test('source markup, malicious URLs and tally fields stay escaped; tri-state affiliation is explicit',()=>{
  assert.equal(partyLine({party:'Labor',current:false}),'Formerly Labor');assert.equal(partyLine({party:'Labor',current:undefined}),'Labor (recorded affiliation)');assert.equal(partyLine({party:'Labor',party_now:'Independent',current:true}),'Independent; formerly Labor');assert.equal(safeHref('javascript:alert(1)'),null);
  const html=renderBillAnswer({title:'<img src=x onerror=bad>',key:'x',divisions:[{key:'x',ayes:'<script>bad</script>',noes:0,url:'javascript:alert(1)'}],summary:{sentences:['</script><script>bad</script>']}},[],new Map()).html;assert.doesNotMatch(html,/<script>|<img|javascript:/);assert.match(html,/&lt;script&gt;/);
});
test('sample HTML stays bounded and boot assets preserve the original app panel IDs',async()=>{
  for(const path of ['/subject/person/david-pocock','/bill/au-federal-r7534','/doc/division-federal-senate-10701'])assert.ok(Buffer.byteLength(await get(path))<1_000_000,path);
  const generated=readFileSync(new URL('spa-shell.js',pub),'utf8');assert.ok(generated.includes('panel-subject'));assert.ok(generated.includes('main.prepend(answer)'));assert.ok(readFileSync(new URL('index.html',pub),'utf8').indexOf('/spa-shell.js')<readFileSync(new URL('index.html',pub),'utf8').indexOf('/app.js'));
});

test('a state division page has one h1, the motion, and its chamber by name: never a raw code',async()=>{
  const html=await get('/doc/division-vic-la-2026-09-10-3');checkHtml(html);
  const d=await read('/divisions/division-vic-la-2026-09-10-3.json');
  const motion=divisionPlain(d.name).split(/(?<=[.!?])\s/)[0];
  assert.ok(html.includes(`<h1>${escapeHtml(motion)}</h1>`),'the h1 is the motion');
  const visible=html.slice(html.indexOf('<body')).replace(/<script[\s\S]*?<\/script>/g,'').replace(/<[^>]+>/g,' ');
  assert.doesNotMatch(visible,/\bvic_la\b/);
  assert.ok(visible.includes('Legislative Assembly (Victoria)'));
  assert.doesNotMatch(html.match(/<title>([^<]*)<\/title>/)[1],/vic_la/);
});

// The nightly exports division JSON; the Worker must format its question as
// well as the same record embedded in a bill's crawlable answer.
test('reported TVFY division routes render Markdown blocks from local exports',async()=>{
  for(const path of ['/doc/division-federal-senate-10178']) {
    const html=await get(path);checkHtml(html);
    const answer=prerenderBody(html);
    assert.doesNotMatch(answer,/###|&gt; /);
    assert.match(answer,/<strong>What is the bill&#39;s main idea\?<\/strong>/);
    assert.match(answer,/<blockquote><p><em>Amends the Criminal Code Act 1995/);
    assert.match(answer,/href="https:\/\/www.openaustralia.org.au\/senate/);
  }
});

test('built SSR pages for every route type expose one canonical, factual content and canonical entity URLs',async()=>{
  const seats=await read((await read('/electorates/manifest.json')).index_url);
  const recipient=(await read('/graph/grants.federal.json')).recipients.find(r=>r.k==='company');
  const supplier=(await read('/suppliers.json')).suppliers[0];
  const agency=(await read('/agencies.json')).agencies[0];
  const campaigner=(await read('/graph/campaigners.json')).entities[0];
  // The reports are withheld by default (REPORTS_ENABLED); reports-off.test.mjs covers their pages.
  const instrument=Object.keys((await read('/instruments/manifest.json')).lookup)[0];
  const paths=['/','/ask','/ask?q=example','/ask?view=search&q=example','/money','/money?journey=minerals','/money/receipts','/money/receipts?jur=qld','/declared?party=Labor','/connections?entity=example','/money/grants','/money/grants?jur=federal&program=GO3141','/bills','/connections','/explore','/money/contracts','/about','/methods','/stats','/declared','/expenses','/privacy','/support','/subject/topic','/subject/topic/housing',...['person','party','electorate','donor','supplier','agency','campaigner'].map(k=>`/subject/${k}`),'/subject/person/bruce-baird','/subject/party/labor',seats.electorates[0].url,`/subject/supplier/${supplier.id}`,`/subject/agency/${agency.id}`,`/subject/campaigner/${encodeURIComponent(campaigner.name)}`,'/subject/donor/Clubs%20NSW','/bill/au-federal-r7537','/bill/au-federal-r7534','/doc/division-federal-representatives-10266',`/money/grants/federal/recipient/${encodeURIComponent(recipient.id)}`,'/instruments',`/instrument/${instrument}`,'/map','/community'];
  for(const path of paths) {
    const html=await get(path);
    assert.equal((html.match(/<link\b[^>]*rel="canonical"/g)||[]).length,1,path);
    assert.doesNotMatch(html,/www\.opax\.com\.au|(?:Loading(?:\s|&|…|\.)|Opening (?:the|a) |could not load|script error|ReferenceError|TypeError|SyntaxError)/i,path);
    assert.doesNotMatch(html,/href="(?:https:\/\/opax\.com\.au)?\/(?:search|home)(?:[?"#])/i,path);
    const text=html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/g,'').replace(/<[^>]+>/g,' ').trim();
    assert.ok(text.length>100,path);
    // No association wording ("X is linked to Y"). /privacy may say data is "not linked to you":
    // that is the App Store's own label term (Data Not Linked to You), not an association.
    assert.doesNotMatch(text,/linked to(?! you\b)/i,path);
    for(const match of html.matchAll(/(?:href|content)="((?:https?:\/\/(?:www\.)?opax\.com\.au)?\/subject\/(person|party)\/[^"?#]+)[^"]*"/g)) {
      const slug=match[1].split('/').at(-1);
      assert.match(slug,/^[a-z0-9]+(?:-[a-z0-9]+)*$/,path+' '+match[1]);
    }
    for(const match of html.matchAll(/https?:\/\/(?:www\.)?opax\.com\.au\/subject\/(?:person|party)\/([^"?#\\<]+)/g)) assert.match(match[1],/^[a-z0-9]+(?:-[a-z0-9]+)*$/,path);
    const canonical=html.match(/<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"/)[1];
    assert.ok(canonical.startsWith(origin+'/'),path);
    if(['/money?journey=minerals','/ask?q=example','/ask?view=search&q=example','/money/receipts?jur=qld','/declared?party=Labor','/connections?entity=example'].includes(path)) assert.equal(canonical,origin+path.split('?')[0]);
  }
});

test('page aliases, including combined www/path aliases, redirect once to an exported 200 page',async()=>{
  const seats=(await read((await read('/electorates/manifest.json')).index_url)).electorates;
  const seat=seats.find(e=>seats.filter(s=>s.name===e.name).length===1);
  const cases=[
    ['/subject/person/Bruce%20Baird','/subject/person/bruce-baird'],
    ['/subject/person/Jess%20Pugh','/subject/person/pugh'],['/subject/person/Scott%20Stewart','/subject/person/stewart'],['/subject/person/Zo%C3%AB%20Daniel','/subject/person/zoe-daniel'],
    ['/subject/person/jess-pugh','/subject/person/pugh'],['/subject/person/scott-stewart','/subject/person/stewart'],
    // A surname print folded into its person (scripts/roster_fold.py) forwards to the person.
    ['/subject/person/Shoebridge','/subject/person/david-shoebridge'],['/subject/person/shoebridge','/subject/person/david-shoebridge'],
    // A row folded into the person holding its verified id (fold_ids) keeps its old address as a forward:
    // its own slug, its printed name, and the suffixed slug a spelling twin held.
    ['/subject/person/mark-christopher-butler','/subject/person/mark-butler'],['/subject/person/Mark%20Christopher%20Butler','/subject/person/mark-butler'],
    ['/subject/person/katter-bob-jnr','/subject/person/bob-katter'],['/subject/person/robert-baldwin','/subject/person/bob-baldwin'],
    ['/subject/person/deb-oneill','/subject/person/deborah-oneill'],
    ['/subject/person/brendan-oconnor-4272656e64616e204f2019436f6e6e6f72','/subject/person/brendan-oconnor'],
    ['/subject/person/BRUCE-BAIRD/','/subject/person/bruce-baird'],
    ['/person/Bruce%20Baird','/subject/person/bruce-baird'],
    ['/subject/mp/Bruce%20Baird','/subject/person/bruce-baird'],
    ['/subject/people/Bruce%20Baird','/subject/person/bruce-baird'],
    ['/subject/party/Labor/','/subject/party/labor'],
    ['/party/Labor','/subject/party/labor'],
    [`/subject/electorate/${seat.electorate_id}`,seat.url],
    [`/subject/electorate/${encodeURIComponent(seat.name)}`,seat.url],
    ['/bill/AU-FEDERAL-R7537/','/bill/au-federal-r7537'],
    ['/division/federal-representatives-10266','/doc/division-federal-representatives-10266'],
    ['/division/division-federal-representatives-10266/','/doc/division-federal-representatives-10266'],
    ['/doc/federal-representatives-10266','/doc/division-federal-representatives-10266'],
    ['/money/','/money'],['/map/','/map'],['/community/','/community'],['/map.html','/map'],['/connections.html','/connections'],['/community.html','/community'],
    ...(await read('/hubs/index.json')).pages.map(p=>[p.path+'/',p.path]),
  ];
  for(const [path,target] of cases) for(const host of ['opax.com.au','www.opax.com.au']) for(const method of ['GET','HEAD']) {
    const response=await worker.fetch(new Request(`https://${host}${path}`,{method}),env,{waitUntil(){}});
    assert.equal(response.status,host.startsWith('www.') && !/^\/(sitting|estimates)(\/|$)/.test(target)?308:301,path);
    assert.equal(response.headers.get('location'),origin+target,path);
    const landed=await worker.fetch(new Request(response.headers.get('location'),{method}),env,{waitUntil(){}});
    assert.equal(landed.status,200,path);
    if(method==='GET') assert.ok((await landed.text()).includes(`rel="canonical" href="${origin+target}"`),path);
  }
  for(const path of ['/bill/AU-FEDERAL-NONEXISTENT','/division/federal-representatives-99999999','/subject/person/null','/sitting/2026-10-13/','/estimates/unknown/']) {
    const r=await worker.fetch(new Request(origin+path),env,{waitUntil(){}});
    assert.equal(r.status,404,path);assert.equal(r.headers.get('location'),null,path);
  }
});

test('bill SSR links dated divisions to their member records and preserves related bills',async()=>{
  const html=await get('/bill/au-federal-r7534');
  assert.match(html,/data-vote-table/);
  assert.match(html,/href="\/doc\/division-federal-senate-10701"/);
  assert.match(html,/Limitation of debate, 19 Aug 2026/);
  const bill=await get('/bill/au-federal-r7537');
  for(const fact of ['Andrew Gee','Introduced','Second reading','Machine-written','2026-09-07','Other bills from this sponsor']) assert.ok(bill.includes(fact),fact);
  assert.match(bill,/href="\/subject\/party\/independent"[^>]*>Independent<\/a>/);
  assert.doesNotMatch(bill,/Independent Members/);
  // The pill says it once; no sentence beside it repeats it.
  assert.match(bill,/<span class="ui-machine-pill" title="[^"]+">.*Machine-written<span class="visually-hidden">, not part of the record<\/span><\/span> As at 2026-09-07\./);
  assert.doesNotMatch(bill,/>Written by a model|not the record\b/);
  assert.match(bill,/href="\/subject\/person\/andrew-gee"/);
  assert.match(bill,/href="\/bill\/au-federal-r7450"/);
  assert.doesNotMatch(await get('/subject/person/bruce-baird'),/Died \d/);
});

test('division and voting table URL state is noindex with a clean canonical',async()=>{
  for(const path of ['/bill/au-federal-r7534?dv.q=reading','/subject/person/david-pocock?vr.f.vote=Aye','/sitting/2026-09-14?dv.sort=date:asc']) {
    const response=await worker.fetch(new Request(origin+path),env,{waitUntil(){}});
    assert.equal(response.headers.get('x-robots-tag'),'noindex');
    const html=await response.text();
    assert.match(html,/<meta name="robots" content="noindex">/);
    assert.ok(html.includes(`rel="canonical" href="${origin+path.split('?')[0]}"`));
  }
});

test('supplier SSR carries agency facts, contract references and related suppliers without individual donor links',async()=>{
  const html=await get('/subject/supplier/s-f93824d9abc756c8f32f');
  for(const fact of ['Department of Foreign Affairs and Trade','CN4248039','2026-02-24','112,216','Other suppliers to these agencies','An association does not prove influence']) assert.ok(html.includes(fact),fact);
  assert.match(html,/tenders\.gov\.au\/Search\/KeywordSearch\?keyword=CN4248039/);
  const answer=prerenderBody(html);
  assert.doesNotMatch(answer,/linked to|href="\/subject\/donor\//i);
});

test('all exported bill bodies preserve member identities and complete source content',async t=>{
  const {personIndex}=await import('../src/person-slug.ts');
  const roster=await read('/parliamentarians.json');const people=roster.people;
  const identity=personIndex(people);
  const index=await read('/bills/index.json');
  const summaries=new Map((await read('/divisions/index.json')).divisions.map(d=>[d.key,d]));
  let worstBytes={bytes:0},worstLinks={links:0};
  const emitted=new Set();let checked=0;
  for(const file of readdirSync(new URL('bills/',pub)).filter(f=>f.endsWith('.json')&&f!=='index.json')) {
    const b=await read('/bills/'+file);
    const recent=new Set([...(b.divisions || [])].sort((a,b)=>String(b.date || '').localeCompare(String(a.date || ''))).slice(0,3).map(d=>d.key));
    const divisions=await Promise.all((b.divisions || []).map(async d=>({...d,...summaries.get(d.key),...(recent.has(d.key)?await read(`/divisions/division-${d.key.replace(/^division-/, '')}.json`).catch(()=>null):{})})));
    let html;assert.doesNotThrow(()=>{html=renderBillAnswer({...b,divisions},people,identity.slugOf,index.bills).html;},b.key);
    assert.doesNotMatch(html,/record exceeds the page display limit/,b.key);
    const bytes=Buffer.byteLength(html),links=internalLinkCount(html),words=html.replace(/<[^>]*>/g,' ').trim().split(/\s+/).length;
    assert.ok((html.match(/data-full-members=/g)||[]).length<=3,b.key);
    for(const m of html.matchAll(/href="(\/subject\/person[^"?#]*)/g)) emitted.add(m[1]);
    if(bytes>worstBytes.bytes)worstBytes={key:b.key,bytes,links,words};
    if(links>worstLinks.links)worstLinks={key:b.key,bytes,links,words};
    checked++;
  }
  assert.equal(checked,index.bills.length);
  // URLs from SSR vote lists join those from every browser name/alias below.
  globalThis.billPersonUrls=emitted;
  t.diagnostic(JSON.stringify({checked,worstBytes,worstLinks}));
  for(const key of new Set([worstBytes.key,worstLinks.key,'au-federal-r5626'])) {
    const html=await get('/bill/'+key);assert.ok(prerenderBody(html).includes('Sources'),key);
  }
});

test('every emitted person URL resolves directly with its matching canonical, including reviewed aliases and accents',async t=>{
  const {personUrl}=await import('../public/canonical-urls.js');
  const {PERSON_PATHS}=await import('../public/person-paths.js');
  assert.equal(personUrl('Jess Pugh'),'/subject/person/pugh');
  assert.equal(personUrl('Scott Stewart'),'/subject/person/stewart');
  assert.equal(personUrl('Zoë Daniel'),'/subject/person/zoe-daniel');
  assert.equal(personUrl('Unverified Display Name'),'/subject/person');
  const manifest=await read('/search-catalog/manifest.json');
  const catalogNames=readdirSync(new URL(`search-catalog/${manifest.version}/`,pub)).filter(f=>f.startsWith('records-'));
  const catalogPaths=(await Promise.all(catalogNames.map(f=>read(`/search-catalog/${manifest.version}/${f}`)))).flat().filter(r=>r.href?.startsWith('/subject/person')).map(r=>new URL(r.href,origin).pathname);
  const paths=new Set([...catalogPaths,...Object.values(PERSON_PATHS.exact),...Object.values(PERSON_PATHS.folded),...(globalThis.billPersonUrls || []),'/subject/person']);
  for(const path of paths){const html=await get(path);assert.equal(html.match(/<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"/)[1],origin+path,path);}
  t.diagnostic(`${paths.size} emitted person paths resolve without a redirect`);
});

test('exposure draft and sponsor full-name bodies return 200 with direct aliases',async()=>{
  const key='au-federal-ed-online-safety-digital-duty-of-care-2026';
  assert.match(await get('/bill/'+key),/Chamber not recorded/);
  const redirect=await worker.fetch(new Request(origin+'/bill/'+key.toUpperCase()),env,{});
  assert.equal(redirect.status,301);assert.equal(redirect.headers.get('location'),origin+'/bill/'+key);
  assert.match(await get('/bill/au-federal-s1479'),/href="\/subject\/person\/mehreen-faruqi">Mehreen Faruqi<\/a>/);
});

test('a bill or division page marks its first-paint h1 as the record title (style.css --type-record-title)',async()=>{
  // The app titles a record in the serif record title; the Worker's h1 must match it, or the swap moves the page.
  for(const path of ['/bill/au-federal-s1479','/doc/division-federal-senate-10701'])
    assert.match(prerenderBody(await get(path)),/^<section id="prerender" data-record-title[ >]/,path);
  assert.doesNotMatch(prerenderBody(await get('/subject/party/labor')),/data-record-title/,'a party page keeps the screen title');
  assert.match(readFileSync(new URL('style.css',pub),'utf8'),/#prerender\[data-record-title\] > h1 \{ font:var\(--type-record-title\); \}/);
});

test('discovery endpoints redirect www once with 301 and serve apex directly',async()=>{
  for(const path of ['/sitemap.xml','/sitemaps/bills-1.xml','/robots.txt','/llms.txt']) for(const method of ['GET','HEAD']) {
    const redirect=await worker.fetch(new Request('https://www.opax.com.au'+path,{method}),env,{});
    assert.equal(redirect.status,301,path);assert.equal(redirect.headers.get('location'),origin+path);
    const apex=await worker.fetch(new Request(origin+path,{method}),env,{});assert.equal(apex.status,200,path);assert.equal(apex.headers.get('location'),null,path);
  }
});

test('noindex 404 bodies emit no canonical or page identity, including unknown reports/topics',async()=>{
  const paths=['/reports/not-a-published-report','/subject/topic/not-a-published-topic','/subject/supplier/not-a-supplier','/subject/agency/not-an-agency','/subject/campaigner/not-a-campaigner','/bill/au-federal-nonexistent','/doc/division-federal-senate-99999999','/instrument/C9999L99999'];
  for(const path of paths){const response=await worker.fetch(new Request(origin+path),env,{});assert.equal(response.status,404,path);assert.equal(response.headers.get('x-robots-tag'),'noindex',path);const html=await response.text();assert.doesNotMatch(html,/<link\b[^>]*rel="canonical"|<script[^>]*id="ld-page"/,path);}
});

test('all SSR body types use factual relationship wording and pair political money with the caveat',async()=>{
  const samples=['/subject/party/labor','/subject/person/anthony-albanese','/subject/donor/Clubs%20NSW','/subject/supplier/s-f93824d9abc756c8f32f','/money','/connections','/explore'];
  const campaigners=(await read('/graph/campaigners.json')).entities;
  for(const c of campaigners){const html=await get('/subject/campaigner/'+encodeURIComponent(c.name));const body=prerenderBody(html);assert.doesNotMatch(body,/linked to/i,c.name);assert.equal(associationCaveat(body,body),body,c.name);}
  for(const path of samples){const body=prerenderBody(await get(path));assert.doesNotMatch(body,/linked to/i,path);assert.match(body,/An association does not prove influence\./,path);}
});

test('association caveat requires a rendered money pairing, not an election coverage gap',async()=>{
  const election=await read('/hubs/vic-election-2026.json');
  for(const {path} of election.pages){
    const r=await worker.fetch(new Request(origin+path),{...env,VIC_ELECTION_HUB_ENABLED:'true'},{});
    assert.equal(r.status,200,path);const html=await r.text();
    assert.doesNotMatch(html,/Not available|Grants by state electorate/,path);
    assert.doesNotMatch(html,/An association does not prove influence/,path);
  }
  const person=await get('/subject/person/anthony-albanese');
  const body=prerenderBody(person);
  assert.match(body,/<h1>Anthony Albanese<\/h1>/);
  assert.match(body,/<h2>Receipt sources to their party<\/h2>[\s\S]*An association does not prove influence\.[\s\S]*\$[\d,]+/);
});

test('server-only pages write the app breadcrumb strip, hidden once the app boots',()=>{
  assert.equal(crumbsHTML([]),'');
  const html=crumbsHTML([{label:'Audit reports',href:'/audit'},{label:'Report <16>'}]);
  assert.match(html,/^<nav class="crumbs prerender-crumbs" aria-label="Breadcrumb"><ol class="wrap crumbs-list">/);
  assert.match(html,/<li><a class="crumb-label" href="\/">Home<\/a><\/li>/);
  assert.match(html,/<a class="crumb-label" href="\/audit">Audit reports<\/a>/);
  assert.match(html,/<li class="crumb-here" aria-current="page"><svg class="crumb-sep"[^>]*>.*<\/svg><span class="crumb-label">Report &lt;16&gt;<\/span><\/li><\/ol><\/nav>$/);
  assert.equal((html.match(/crumb-sep/g)||[]).length,2);
  assert.doesNotMatch(crumbsHTML([{label:'x',href:'javascript:alert(1)'},{label:'y'}]),/javascript:/);
  assert.match(crumbsHTML([{label:'a'.repeat(80)}]),/a{59}…<\/span>/);
  const block=answerBlock('Title','Sentence.','',[{label:'Sitting weeks',href:'/sitting'},{label:'Week'}]);
  assert.match(block,/<section id="prerender" class="wrap"><h1>Title<\/h1><p>Sentence.<\/p><\/section>$/,'one title, no kicker');
  assert.ok(block.indexOf('prerender-crumbs')<block.indexOf('id="prerender"'));
  // nav.css draws the trail (the old strip rules left style.css with the nav refactor).
  const css=readFileSync(new URL('nav.css',pub),'utf8');
  assert.match(css,/\.spa-ready \.prerender-crumbs, \.spa-booting \.prerender-crumbs \{ display: none; \}/);
});

test('an address nothing answers gets the site page, noindex, with a way on; a missing file stays plain',async()=>{
  for(const path of ['/no-such-page-p5','/no/such/page/','/old-page.html']){
    const response=await worker.fetch(new Request(origin+path),env,{waitUntil(){}});
    assert.equal(response.status,404,path);assert.equal(response.headers.get('x-robots-tag'),'noindex',path);
    const html=await response.text();
    assert.match(html,/<title>Nothing at this address · OPAX<\/title>/,path);
    assert.match(html,/<nav class="crumbs prerender-crumbs"[^>]*>.*<span class="crumb-label">Page not found<\/span>/s,path);
    // The one not-found block (public/not-found.js): a title, one line, the search and a way home.
    assert.match(html,/<section class="not-found" data-not-found="page"[^>]*><div class="not-found-art" aria-hidden="true"><\/div><h1 id="not-found-title" tabindex="-1">Nothing at this address<\/h1><p class="not-found-line">The link may be old, or the record may not be published yet\.<\/p><form class="not-found-search" action="\/ask" method="get" role="search">/,path);
    assert.match(html,/<a class="ui-button" href="\/">Go to the home page<\/a>/,path);
    // The canonical goes with the status; the app scripts go in the real HTMLRewriter (not modelled here).
    assert.doesNotMatch(html,/rel="canonical"/,path);
  }
  for(const path of ['/no-such-script.js','/missing.png']){
    const response=await worker.fetch(new Request(origin+path),env,{waitUntil(){}});
    assert.equal(response.status,404,path);assert.doesNotMatch(await response.text(),/Nothing at this address · OPAX/,path);
  }
});
test('every empty record address is the one not-found block, served without the app, still a 404',async()=>{
  const index=await read('/graph/donor-index.json');
  const cases=[
    ['/this-page-does-not-exist','Nothing at this address','this page does not exist','/'],
    ['/subject/person/zz-nobody-here','No parliamentarian at this address','zz nobody here','/subject/person'],
    ['/subject/donor/Zzqx%20Nobody%20Pty%20Ltd',"This donor isn't in OPAX",'Zzqx Nobody Pty Ltd','/subject/donor'],
    ['/bill/au-federal-r99999','No bill at this address','','/bills'],
    ['/doc/division-federal-senate-9999999','No division at this address','','/bills'],
    ['/subject/electorate/federal-representatives-nsw-nowhere','No electorate at this address','nowhere','/subject/electorate'],
    ['/money/grants/federal/recipient/abn:00000000000','No grant recipient at this address','','/money/grants'],
  ];
  for(const [path,title,words,pill] of cases){
    const response=await worker.fetch(new Request(origin+path),env,{waitUntil(){}});
    assert.equal(response.status,404,path);
    const html=await response.text();
    const block=html.slice(html.indexOf('<section id="prerender"'),html.indexOf('</section></section>')+20);
    assert.ok(block.includes(`<h1 id="not-found-title" tabindex="-1">${escapeHtml(title)}</h1>`),path);
    assert.ok(html.includes(`<title>${escapeHtml(title)} · OPAX</title>`),`${path}: the tab says what the heading says`);
    assert.ok(block.includes(`name="q" type="search" value="${words}"`),path);
    assert.ok(block.includes(`<a class="ui-button" href="${pill}">`),path);
    // No profile shell, no source line, no alarm, never the raw identifier.
    assert.doesNotMatch(block,/subject-portrait|ui-source|role="alert"|r99999|9999999|00000000000|zz-nobody-here/,path);
    assert.doesNotMatch(html,/<script[^>]*src="\/(?:app|spa-entry|spa-shell)\.js/,path);
    assert.match(html,/<link rel="stylesheet" href="\/not-found\.css"[^>]*><script type="module" src="\/not-found\.js"><\/script>/,path);
    assert.match(html,/<meta name="robots" content="noindex">/,path);
  }
  // A donor name any return holds keeps its page (Jake, 16 Oct): one outside the money map's own donors.
  const graphs=new Set();
  for(const path of ['/graph/money.json','/graph/money.qld.json','/graph/money.vic.json','/graph/money.tas.json'])
    for(const n of (await read(path)).nodes) if(n.kind==='donor') graphs.add(n.label);
  const once=index.donors.find(d=>!graphs.has(d.label) && (d.returnReferences||[]).length===1 && /^[\w .&'-]+$/.test(d.label));
  assert.ok(once,'a donor in one return, outside the map');
  const kept=await worker.fetch(new Request(origin+'/subject/donor/'+encodeURIComponent(once.label)),env,{waitUntil(){}});
  assert.equal(kept.status,200,once.label);
  const keptHtml=await kept.text();
  assert.doesNotMatch(keptHtml,/data-not-found/,once.label);
  assert.match(keptHtml,/<script[^>]*src="\/app\.js/,once.label);
});
test('/privacy and /support are served whole, from their panels, with canonical links',async()=>{
  const types=['Email Address','User ID','Audio Data','Other User Content','Product Interaction','Search History','Other Diagnostic Data'];
  for(const [path,name,facts] of [['/privacy','privacy',['What OPAX collects and who receives it','id="privacy-app"','id="privacy-deletion"','id="voice"','privacy@opax.com.au','Noice Pty Ltd',...types]],['/support','support',['Help with OPAX','id="support-contact"','id="support-report"','id="support-delete"','support@opax.com.au','8-digit deletion code']]]){
    const html=await get(path);checkHtml(html);
    assert.match(html,new RegExp(`<link rel="canonical" href="https://opax\\.com\\.au${path}"`),path);
    assert.match(html,new RegExp(`<section id="prerender" class="wrap policy-page" data-panel-copy="${name}">`),path);
    const main=html.match(/<main\b[^>]*data-server-rendered[^>]*>([\s\S]*?)<\/main>/)[1];
    for(const fact of facts)assert.ok(main.includes(fact),`${path}: ${fact}`);
    assert.doesNotMatch(main,/An association does not prove influence/,path);
    assert.doesNotMatch(main.match(/<section id="prerender"[^>]*>/)[0],/\shidden/,`${path}: the copy is visible without scripts`);
  }
  const shell=readFileSync(new URL('spa-shell.js',pub),'utf8');
  assert.ok(shell.includes('if(answer.hasAttribute("data-panel-copy"))for(const el of answer.querySelectorAll("[id]"))el.removeAttribute("id");main.prepend(answer);'));
});

test('/terms and /security are served whole as HTML, with canonical links and no drafting marks',async()=>{
  for(const [path,name,title,facts] of [
    ['/terms','terms','Terms of use · OPAX',['Using OPAX','Last updated 14 November 2026','Noice Pty Ltd (ABN 91 634 536 360)','the law of Victoria, Australia','You keep the rights in what you write','support@opax.com.au','href="/security"','Australian Consumer Law']],
    ['/security','security','Security · OPAX',['Reporting a security problem','Last updated 14 November 2026','https://github.com/jaketracey/opax/security/advisories/new','mailto:support@opax.com.au?subject=Security','within 5 working days','Testing in good faith','href="/terms"']]]){
    const r=await worker.fetch(new Request(origin+path),env,{waitUntil(){}});
    assert.equal(r.status,200,path);
    assert.match(r.headers.get('content-type')||'',/^text\/html/,path);
    const html=await r.text();checkHtml(html);
    assert.match(html,new RegExp(`<link rel="canonical" href="https://opax\\.com\\.au${path}"`),path);
    assert.match(html,new RegExp(`<meta property="og:url" content="https://opax\\.com\\.au${path}"`),path);
    assert.ok(html.includes(`<title>${title}</title>`),path);
    assert.match(html,new RegExp(`<section id="prerender" class="wrap policy-page" data-panel-copy="${name}">`),path);
    const main=html.match(/<main\b[^>]*data-server-rendered[^>]*>([\s\S]*?)<\/main>/)[1];
    for(const fact of facts)assert.ok(main.includes(fact),`${path}: ${fact}`);
    const copy=main.match(/<section id="prerender"[\s\S]*?<\/section>/)[0];
    assert.doesNotMatch(copy.replace(/<[^>]+>/g,' '),/[\[\]\u2014]|Jake:|TODO|placeholder/i,`${path}: no brackets, drafting notes or em dashes`);
    assert.doesNotMatch(main,/An association does not prove influence/,path);
  }
});
test('/.well-known/security.txt is plain text with contacts, a future Expires and its canonical',async()=>{
  const r=await worker.fetch(new Request(origin+'/.well-known/security.txt'),env,{waitUntil(){}});
  assert.equal(r.status,200);
  assert.equal(r.headers.get('content-type'),'text/plain; charset=utf-8');
  const body=await r.text();
  const fields=body.trim().split('\n').map(l=>l.split(/: (.*)/s).slice(0,2));
  const all=k=>fields.filter(([f])=>f===k).map(([,v])=>v);
  assert.deepEqual(all('Contact'),['https://github.com/jaketracey/opax/security/advisories/new','mailto:support@opax.com.au?subject=Security']);
  assert.deepEqual(all('Canonical'),['https://opax.com.au/.well-known/security.txt']);
  assert.deepEqual(all('Policy'),['https://opax.com.au/security']);
  const [expires]=all('Expires');
  assert.match(expires,/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/);
  // RFC 9116 wants a renewal before it lapses: fail 30 days ahead, not after.
  assert.ok(Date.parse(expires)-Date.now()>30*864e5,`Expires ${expires} is within 30 days: renew it`);
  assert.ok(Date.parse(expires)-Date.now()<=366*864e5,'Expires is at most a year away');
});
test('/.well-known/apple-app-site-association is JSON from the Worker itself, never a redirect',async()=>{
  // A made-up team: the real one is the Worker var APPLE_TEAM_ID, not in the repository.
  const withTeam={...env,APPLE_TEAM_ID:'A1B2C3D4E5'};
  const path='/.well-known/apple-app-site-association';
  for(const suffix of ['','?utm_source=x']){
    const r=await worker.fetch(new Request('https://opax.com.au'+path+suffix),withTeam,{waitUntil(){}});
    assert.equal(r.status,200,suffix);
    assert.equal(r.headers.get('content-type'),'application/json');
    assert.equal(r.headers.get('location'),null);
    const {applinks}=await r.json();
    assert.deepEqual(applinks.details[0].appIDs,['A1B2C3D4E5.au.com.opax.app']);
    assert.ok(applinks.details[0].components.some(c=>c['/']==='/bill/*'&&!c.exclude));
    assert.ok(applinks.details[0].components.some(c=>c['/']==='/api/*'&&c.exclude===true));
  }
  // www is not an associated domain: a 404 there, not the 308 other paths get.
  const www=await worker.fetch(new Request('https://www.opax.com.au'+path),withTeam,{waitUntil(){}});
  assert.equal(www.status,404);
  assert.equal(www.headers.get('location'),null);
  // Unset, every link stays on the web.
  const unset=await worker.fetch(new Request('https://opax.com.au'+path),{...env,APPLE_TEAM_ID:undefined},{waitUntil(){}});
  assert.equal(unset.status,404);
});

test('ordinary Victorian electorate summaries carry no electoral authorisation: the election is over',async()=>{
  const manifest=await read('/electorates/manifest.json');
  const index=await read(manifest.index_url);
  for(const entry of index.electorates.filter(e=>e.jurisdiction==='vic')) {
    const html=await get(entry.url);
    assert.doesNotMatch(html,/Authorised by|class="authorisation/,entry.url);
    assert.doesNotMatch(prerenderBody(html),/<footer\b/,entry.url);
  }
  // Whatever the retired hub's flag says.
  const seat=index.electorates.find(e=>e.jurisdiction==='vic');
  for(const flag of ['true','false']) {
    const r=await worker.fetch(new Request(origin+seat.url),{...env,VIC_ELECTION_HUB_ENABLED:flag},{waitUntil(){}});
    assert.equal(r.status,200);assert.doesNotMatch(await r.text(),/Authorised by|class="authorisation/,flag);
  }
});
test('bill answers name every sponsor, show the source stage wording and never borrow the roster party (bills-001/004/005/006/007)',()=>{
  const people=[{name:'Peter Whish-Wilson',pid:'10780',party:'Independent',chambers:['senate'],states:['TAS'],current:false}];
  const row=(event_raw,extra={})=>({stage:'other',date:'2017-03-20',house:'senate',url:'https://www.aph.gov.au/x',event_raw,...extra});
  const html=renderBillAnswer({title:'Example Bill 2017',key:'x',sponsor:'WHISH-WILSON, Sen Peter',sponsor_person_id:'10780',portfolio:'(s) WHISH-WILSON, Sen Peter',
    sponsors:[{name:'WHISH-WILSON, Sen Peter',person_id:'10780',party:null},{name:'HANSON, Sen Pauline',person_id:null,party:'One Nation'}],
    key_dates:[row('Order of the day removed'),row('Order of the day removed'),row('Second reading',{stage:'second_reading',negatived:true})],divisions:[]},people,new Map(),[]).html;
  assert.match(html,/<dt>Co-sponsors<\/dt><dd>HANSON, Sen Pauline \(One Nation\)<\/dd>/);
  assert.ok(!html.includes("Sponsor's recorded party"),'no roster party stands in for the recorded one');
  assert.ok(!html.includes('(s) WHISH'),'a private print is not a portfolio');
  assert.equal(html.split('Order of the day removed').length-1,1,'an exact repeat is shown once');
  assert.match(html,/Second reading \(not agreed\)/);
  assert.doesNotMatch(html,/negatived/i);
});
test('server pages leave out empty sections, heading and all',async()=>{
  const bill=renderBillAnswer({title:'Example Bill 2026',key:'x',sponsor:'Example Member',portfolio:'Example Portfolio',divisions:[]},[],new Map(),[]).html;
  for(const gone of ['Plain-language summary','answer-notice','Other bills from this sponsor','Other bills in this portfolio','in this export','in the export'])assert.ok(!bill.includes(gone),gone);
  const withRows=renderBillAnswer({title:'Example Bill 2026',key:'x',sponsor:'Example Member',portfolio:'Example Portfolio',divisions:[],summary:{sentences:['It does a thing.']}},[],new Map(),[{key:'y',title:'Other Example Bill 2026',sponsor:'Example Member',portfolio:'Other'}]).html;
  assert.match(withRows,/<h2>Plain-language summary<\/h2>/);assert.match(withRows,/<h2>Other bills from this sponsor<\/h2>/);assert.ok(!withRows.includes('Other bills in this portfolio'));
  const p={name:'Example Member',pid:'123',party:'Independent',chambers:['senate'],current:true};
  const readFixture=async path=>{if(path==='/votes.json')return {_names:{}};throw Error('Missing');};
  const person=(await renderPersonAnswer(p,readFixture,new Map(),undefined,undefined,{})).html;
  for(const gone of ['Declared interests','Bills sponsored','in this export'])assert.ok(!person.includes(gone),gone);
});

// A donor no party return lists (empty typed cells, #347): the server page said
// "$0 across 0 receipts" in its description, prerender and share card. It now says
// no party return lists a receipt from it, and what its own donor returns declare.
test('server donor page: a donor no party return lists says so and what its own returns declare, never $0 across 0 receipts',async()=>{
  for(const [label,declared] of [['Goldman Sachs Australia Pty Ltd','Donor returns declare $847,340 across 65 records'],['Virgin Australia Airlines Pty Ltd','Donor returns declare $81,000 across 6 records'],['Ventyx Pty Ltd','Donor return declares $22,000 across 1 record']]){
    const html=await get('/subject/donor/'+encodeURIComponent(label));
    const description=html.match(/<meta name="description" content="([^"]*)"/)[1];
    const main=stripTags(html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)[1]);
    for(const text of [description,main]){
      assert.doesNotMatch(text,/\$0(?![\d.,])|\b0 receipts\b/,label);
      assert.doesNotMatch(text,/receipt from it|its own donor return/i);
      assert.ok(text.includes('No party return lists a matching receipt'),`${label}: ${text.slice(0,300)}`);
    }
    assert.ok(main.includes(declared),`${label}: ${main.slice(0,400)}`);
  }
  // Public Funding only (A35): on the party's return as public funding, never the declared-only line.
  const efa=await get('/subject/donor/'+encodeURIComponent('NSW Efa'));
  for(const text of [efa.match(/<meta name="description" content="([^"]*)"/)[1],stripTags(efa.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)[1])]){
    assert.ok(text.includes("public funding, which is election funding, not a donation"),text.slice(0,300));
    assert.doesNotMatch(text,/No party return lists|own donor returns? declares?|\$0(?![\d.,])/);
  }
  const pratt=await get('/subject/donor/'+encodeURIComponent('Pratt Holdings Pty Ltd'));
  const description=pratt.match(/<meta name="description" content="([^"]*)"/)[1];
  assert.match(description,/Pratt Holdings Pty Ltd · \$[\d.]+m across [\d,]+ receipts/);
  assert.doesNotMatch(description,/No party return lists/);
});

test('a dead bill answer and its related rows state the exact ending, and older files keep the status',()=>{
  const related=[{key:'au-federal-r2',title:'Other Bill 2018',sponsor:'BANDT, Adam, MP',introduced:'2018-02-12',status:'lapsed',ended:'discharged',ended_label:'Discharged from the Notice Paper'},
    {key:'au-federal-r3',title:'Third Bill 2018',sponsor:'BANDT, Adam, MP',introduced:'2018-03-12',status:'lapsed'}];
  const bill={title:'National Integrity Commission Bill 2017',key:'au-federal-r1',sponsor:'BANDT, Adam, MP',status:'lapsed',status_as_of:'2018-06-26',ended:'removed',ended_label:'Removed from the Notice Paper',divisions:[]};
  const html=renderBillAnswer(bill,[],new Map(),related).html;
  assert.match(html,/Removed from the Notice Paper, as at 2018-06-26\./);
  assert.match(html,/Other Bill 2018<\/a> — introduced 2018-02-12, Discharged from the Notice Paper</);
  assert.match(html,/Third Bill 2018<\/a> — introduced 2018-03-12, lapsed</);
  const {ended,ended_label,...plain}=bill;
  assert.match(renderBillAnswer(plain,[],new Map(),[]).html,/lapsed, as at 2018-06-26\./);
});

test('member pages open with party totals and keep the full table on demand',async()=>{
  const path='/subject/person/anthony-albanese';
  const html=await get(path);
  assert.ok(Buffer.byteLength(html)<300_000);
  assert.ok(html.includes(`href="${path}?partyMoneyAEC.page=1#person-party-money-aec"`));
  assert.doesNotMatch(html,/id="person-party-money-aec"/);
  const full=await get(path+'?partyMoneyAEC.page=1');
  assert.match(full,/id="person-party-money-aec"/);
});

test('federal speeches have one chamber and date matched sitting link before scripts run', async t => {
  const cache = globalThis.caches.default;
  const match = cache.match;
  t.after(() => { cache.match = match });
  const sitting = 'https://parlinfo.aph.gov.au/parlInfo/search/display/display.w3p;adv=yes;orderBy=_fragment_number,doc_date-rev;page=0;query=Dataset%3Ahansardr,hansardr80%20Date%3A26%2F11%2F2026;rec=0;resCount=Default';
  for (const [slug, speaker, date] of [['speech-1635687', 'Jim Chalmers', '2026-11-26'],
    ['speech-1635640', 'Henry Pike', '2026-11-26'], ['speech-900043', 'Example', '2026-11-25']]) {
    cache.match = async req => req.url.includes('resource-body') && req.url.endsWith(slug) ?
      Response.json({speaker, title:'Debate', labels:{kind:'speech', state:'federal', chamber:'representatives'},
        metadata:{date, source_url:sitting.replace('https:', 'http:')}}) : undefined;
    const response = await worker.fetch(new Request(origin + '/doc/' + slug), env, {waitUntil(){}});
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.equal(html.match(/href="https?:\/\/parlinfo\.aph\.gov\.au\//g)?.length || 0, date === '2026-11-26' ? 1 : 0);
    if (date === '2026-11-26') assert.ok(html.includes('href="' + sitting + '"'));
    if (speaker === 'Henry Pike') {
      assert.match(html, /House sitting · Proof Hansard/);
      assert.match(html, /href="\/explainers\/henry-pike-negative-gearing"/);
    }
  }
});

test('Victorian Proof Hansard links both speaking turns before scripts run, without attributing the chamber notes', async t => {
  const cache = globalThis.caches.default;
  const match = cache.match;
  t.after(() => { cache.match = match });
  const slug = 'speech-1639867';
  const first = 'https://www.parliament.vic.gov.au/parliamentary-activity/hansard/hansard-details/HANSARD-2145855009-37613#3';
  const turn = {byline:'The SPEAKER (11:33):', interruption:'Clerk’s note.', source_url:first+'X1'};
  const render = async (change = {}, proof = true) => {
    cache.match = async req => req.url.endsWith('/'+slug) ? Response.json({
      slug, speaker:'John Pesutto', title:'Election of Speaker', labels:{kind:'speech', state:'vic', chamber:'vic_la', source:'vic_hansard'},
      text:['First turn.', turn.interruption, turn.byline, 'Next turn.'].join('\n\n'),
      metadata:{date:'2026-12-21', word_count:50, source_url:first, proof, hansard_continuation:{...turn, ...change}},
    }) : match(req);
    const response = await worker.fetch(new Request(origin+'/doc/'+slug), env, {waitUntil(){}});
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-robots-tag'), 'noindex');
    return response.text();
  };
  const html = await render();
  assert.ok(html.includes('href="'+first+'"'));
  assert.ok(html.includes('href="'+turn.source_url+'"'));
  assert.match(html, /Next turn in Proof Hansard · The SPEAKER \(11:33\):/);
  assert.match(html, /<h1>John Pesutto<\/h1><p>Legislative Assembly \(Victoria\), 21 December 2026\./);
  assert.match(html, /<meta name="description" content="[^"]*two speaking turns[^"]*"/i);
  assert.doesNotMatch(html, /Speech by John Pesutto|50 words from/);
  for (const stale of [await render({byline:'Another member:'}), await render({source_url:first+'X2'}), await render({}, false)]) {
    assert.ok(stale.includes('href="'+first+'"'));
    assert.doesNotMatch(stale, /#3X\d|two speaking turns/i);
  }
});

test('an indexed interrupted proof credits a contributor and keeps a stale combined brief out of the preview', async t => {
  const cache = globalThis.caches.default;
  const match = cache.match;
  t.after(() => { cache.match = match });
  const slug = 'speech-1640097';
  const first = 'https://www.parliament.vic.gov.au/parliamentary-activity/hansard/hansard-details/HANSARD-974425065-37397#1815';
  const turn = {byline:'Richard WELCH:', interruption:'Members interjecting.', source_url:first+'X1'};
  cache.match = async req => req.url.endsWith('/'+slug) ? Response.json({
    slug, speaker:'Richard Welch', title:'Cybersecurity', labels:{kind:'speech', state:'vic', chamber:'vic_lc', source:'vic_hansard'},
    summary:'Stale combined brief.', text:['First turn.', turn.interruption, turn.byline, 'Next turn.'].join('\n\n'),
    metadata:{date:'2026-12-22', word_count:103, source_url:first, proof:true, hansard_continuation:turn},
  }) : match(req);
  const html = await get('/doc/'+slug);
  assert.match(html, /"contributor":\{"@type":"Person","name":"Richard Welch"/);
  assert.match(html, /<meta property="og:description" content="[^"]*Two speaking turns and chamber notes in Proof Hansard/);
  assert.doesNotMatch(html, /Stale combined brief|"author":\{"@type":"Person","name":"Richard Welch"/);
});

test('only confirmed short individual speeches lose indexing, with the source retained',async t=>{
  const cache=globalThis.caches.default;
  const match=cache.match;
  t.after(()=>{cache.match=match});
  for (const [i,[words,type,robots]] of [[79,'member','noindex'],[80,'member','all'],[null,'member','all'],[10,'multi_speaker','all'],[12,'witness','all']].entries()) {
    const slug='speech-'+(900030+i);
    cache.match=async req=>req.url.includes('resource-body') && req.url.endsWith(slug) ?
      Response.json({speaker:'Anthony Albanese',title:'Debate',labels:{kind:'speech',state:'federal',chamber:'representatives',speaker_type:type},
        summary:null,debate:'Budget <debate>',metadata:{date:'2026-01-01',word_count:words,source_url:'https://www.aph.gov.au/'}}) : undefined;
    const response=await worker.fetch(new Request(origin+'/doc/'+slug),env,{waitUntil(){}});
    assert.equal(response.status,200);
    assert.equal(response.headers.get('x-robots-tag'),robots,slug);
    const html=await response.text();
    assert.match(html,/Budget &lt;debate&gt;/);
    assert.match(html,/Official parliamentary record/);
    assert.equal(html.includes('More from Anthony Albanese'),type==='member');
  }
});

test('single award pages feature what was bought and who published it',async()=>{
  const row=(await read('/suppliers.json')).suppliers.find(s=>s.count===1 && s.agency_count===1 && s.name.length<30);
  const contract=(await read(row.profile_path)).profiles[row.id].contracts[0];
  const html=await get('/subject/supplier/'+row.id);
  const description=html.match(/<meta name="description" content="([^"]*)"/)[1];
  assert.match(description,/one Commonwealth contract/);
  assert.ok(description.includes(escapeHtml(contract.agency).slice(0,15)),description);
  assert.match(html,/What the agency bought/);
  assert.doesNotMatch(description,/1 contracts|1 agencies/);
  const donor=await get('/subject/donor/Pratt%20Holdings%20Pty%20Ltd');
  assert.match(donor,/Receipts by year/);
  assert.doesNotMatch(donor,/receipts from it/);
  const report=await get('/report/annual-report-aaf-company-2025-26');
  assert.match(report,/Other reporting years/);
  assert.match(report,/href="\/report\/annual-report-aaf-company-2024-25"/);
});

test('standalone test pages keep sample records out of search indexes', () => {
  const publicDir = new URL('../public/', import.meta.url);
  const tools = readdirSync(publicDir).filter(name => name.endsWith('-test.html') || name === 'datatable-workbench.html');
  assert.ok(tools.includes('qz-test.html'));
  for (const name of tools) {
    const html = readFileSync(new URL(name, publicDir), 'utf8');
    assert.match(html, /<meta name="robots" content="noindex, nofollow">/, name);
  }
});
