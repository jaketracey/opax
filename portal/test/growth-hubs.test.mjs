import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {execFileSync} from 'node:child_process';
import {build} from 'esbuild';
import {deriveWeek,orderedWeeks,currentSittingPath,sittingWeekLink,recentWindow,recentRecords,sydneyDay,latest} from '../public/hubs-data.js';
import {shortDate} from '../public/format.js';
import {divisionTableConfig} from '../public/vote-tables.js';
import {buildHubs} from '../../scripts/build_hubs.mjs';
import {sitemapFiles} from '../../scripts/build_crawl_catalog.mjs';
const root = new URL('../public/',import.meta.url);
const json = async path => JSON.parse(await readFile(new URL(path,root),'utf8'));
const records = JSON.parse(await readFile(new URL('./fixtures/hubs-records.json',import.meta.url),'utf8'));
const calendar = JSON.parse(await readFile(new URL('../../scripts/hubs/sitting-2026.json',import.meta.url),'utf8'));
const compile = async entry => {
  const compiled = await build({entryPoints:[new URL(entry,import.meta.url).pathname],bundle:true,platform:'browser',format:'esm',write:false,external:['node:*'],plugins:[{name:'omit-og',setup(b){b.onResolve({filter:/^\.\/og-render$/},()=>({path:'renderer',namespace:'hub-test'}));b.onLoad({filter:/.*/,namespace:'hub-test'},()=>({contents:'export const renderOgPng=async()=>null; export const renderOgJpeg=renderOgPng;',loader:'js'}));}}]});
  return import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
};
const {renderSittingWeek: rawSittingWeek,renderSittingIndex,hubPage} = await compile('../src/hubs.ts');
const {renderEstimatesRound,estimatesPage} = await compile('../src/estimates.ts');
const rounds = JSON.parse(await readFile(new URL('../../scripts/hubs/estimates-rounds.json',import.meta.url),'utf8'));
// A round page with its agencies block, as the Worker draws it when the transcripts cannot be read.
const renderEstimates = (money, footer) => renderEstimatesRound(rounds,rounds.rounds.find(r => r.id === money.id),null,'2026-11-04',money,footer);
const renderSittingWeek = (data, week, people, slugs, today, footer, query) => rawSittingWeek(data, week, people, slugs, today, footer, query);
const period = calendar.periods.find(w => w.start === '2026-10-12');
const fixtureWeek = deriveWeek(period,records.bills,records.divisions,calendar.updated);
const data = {...calendar,snapshotDate:calendar.updated,billUpdated:'2026-10-04',latestFederalDivision:'2026-08-20',weeks:[fixtureWeek]};
const people = [{name:'Faruqi',pid:'10912'},{name:'Mehreen Faruqi',pid:'10912',speeches:30}];
const slugs = new Map([['Mehreen Faruqi','mehreen-faruqi']]);

test('week fixtures use introduction dates and division dates, exclude states, and respect either sitting house',()=>{
  assert.deepEqual(fixtureWeek.bills.map(b => b.key),['au-federal-house','au-federal-senate']);
  assert.deepEqual(fixtureWeek.divisions.map(d => d.key),['federal-senate-example','federal-reps-example']);
  assert.equal(fixtureWeek.lastmod,'2026-10-15');
  for (const house of ['senate','representatives']) {
    const week = deriveWeek({...period,houses:[house]},records.bills,records.divisions,calendar.updated);
    assert.equal(week.bills.length,1);assert.equal(week.bills[0].originating_house,house);
    assert.equal(week.divisions.length,1);assert.equal(week.divisions[0].house,house);
  }
});
test('SSR week uses the validated sponsor, dated Machine-written label and 2D title with outcome and tally',()=>{
  const page = renderSittingWeek(data,fixtureWeek,people,slugs);
  assert.match(page.html,/href="\/subject\/person\/mehreen-faruqi">Mehreen Faruqi/);
  for (const text of ['Machine-written','Written 13 Oct 2026','A model summary.','The 2D division title','Agreed','Not agreed','Senate two-thirds cut-off','14 Oct 2026']) assert.ok(page.html.includes(text),text);
  assert.match(page.html,/data-label="Ayes"[^>]*>[\s\S]*?class="dt-value">40<\/span>/);
  assert.match(page.html,/data-label="Noes"[^>]*>[\s\S]*?class="dt-value">80<\/span>/);
  assert.doesNotMatch(page.html,/Fallback title/);
  // The error notice: once, directly under the list that holds the machine-written summary, before the source line.
  const NOTICE='<p class="answer-notice">Machine-written summaries can contain errors. Check the original record before relying on one.</p>';
  assert.equal(page.html.split(NOTICE).length,2);
  assert.ok(page.html.indexOf('A model summary.')<page.html.indexOf('</ul>'+NOTICE),'the summary, then the line');
  assert.ok(page.html.indexOf(NOTICE)<page.html.indexOf('ParlInfo bill records'));
  // A week whose bills carry no summary has no line.
  const bare=renderSittingWeek(data,{...fixtureWeek,bills:fixtureWeek.bills.map(({summary:_none,...b})=>b)},people,slugs);
  assert.ok(!bare.html.includes('answer-notice'));assert.ok(!bare.html.includes('Machine-written'));
  assert.equal(page.jsonLd['@graph'][0]['@type'],'Event');
  assert.equal(page.jsonLd['@graph'][1].numberOfItems,4);
  assert.equal(page.jsonLd['@graph'][0].endDate,'2026-10-15');
  const undated = structuredClone(fixtureWeek); delete undated.bills[0].summary.generated_at;
  assert.doesNotMatch(renderSittingWeek(data,undated,people,slugs).html,/A model summary\./);
  const malicious = structuredClone(fixtureWeek);
  malicious.bills[0].title='<img src=x onerror=bad>';
  malicious.bills[0].sources=[{kind:'billhome',url:'javascript:alert(1)'}];
  malicious.divisions[0].ayes='<script>bad</script>';
  assert.doesNotMatch(renderSittingWeek(data,malicious,people,slugs).html,/<img|<script>|javascript:/);
});
test('empty week retains calendar facts and a zero-row division table',()=>{
  const week = deriveWeek(period,[],[],calendar.updated);
  const page = renderSittingWeek({...data,weeks:[week]},week,[],new Map(),'2026-10-16');
  for (const fact of ['12 Oct 2026','15 Oct 2026','House of Representatives','Senate','14 Oct 2026','Bill records updated 4 Oct 2026. Later changes may be missing.']) assert.ok(page.html.includes(fact),fact);
  assert.doesNotMatch(page.html,/class="hub-jump sitting-links"/);
  assert.doesNotMatch(page.html,/loading|opening|<h2[^>]*>Bills introduced|<h2[^>]*>Divisions held|<ul class="[^"]*hub-records[^"]*"/i);
  assert.match(page.html,/data-vote-table/);
  assert.match(page.html,/Showing 0–0 of 0/);
  assert.match(page.html,/data-export disabled/);
  assert.equal(week.lastmod,calendar.updated);
});
test('bill rows have one introduction meta line, portfolio fallback and no missing-summary placeholder',()=>{
  const week = structuredClone(fixtureWeek);
  week.bills[1].portfolio = 'Health, Disability and Ageing';
  const html = renderSittingWeek(data,week,people,slugs).html;
  assert.match(html,/Introduced 12 Oct 2026 · House of Representatives · <a[^>]+>Mehreen Faruqi/);
  assert.match(html,/Introduced 14 Oct 2026 · Senate · Health, Disability and Ageing/);
  const billSection = html.match(/<h2[^>]*>Bills introduced[\s\S]*?<\/section>/)[0];
  assert.equal((billSection.match(/12 Oct 2026/g)||[]).length,1);
  assert.equal((billSection.match(/14 Oct 2026/g)||[]).length,1);
  assert.doesNotMatch(billSection,/Sponsor not recorded|No dated machine-written summary/);
  delete week.bills[1].portfolio;
  assert.match(renderSittingWeek(data,week,people,slugs).html,/Sponsor not recorded/);
});
test('missing divisions state actual federal export coverage rather than an upstream publication delay',async()=>{
  const index = await json('hubs/index.json');
  const week = {...index.weeks.find(w => w.start === '2026-09-14'),divisions:[]};
  for (const coverage of ['2026-08-20','2026-09-11']) {
    const page = await hubPage('sitting',week.start,async()=>({...index,snapshotDate:'2026-10-10',latestFederalDivision:coverage,weeks:[week]}),[],new Map(),'2026-10-10');
    assert.ok(page.html.includes(`Federal divisions on record run to ${shortDate(coverage)}; later divisions will appear here.`));
    assert.match(page.html,/Published snapshot 10 Oct 2026/);
    assert.doesNotMatch(page.html,/aren't in the published record yet|No divisions|<h2[^>]*>Divisions held|Divisions[^<]*<span class="hub-count">0/);
  }
  assert.match(renderSittingWeek({...index,latestFederalDivision:''},week,[],new Map(),'2026-10-10').html,/No federal divisions on record yet/);
  const upcoming = deriveWeek(period,[],[],calendar.updated);
  assert.doesNotMatch(renderSittingWeek(data,upcoming,[],new Map(),'2026-10-10').html,/on record run to|aren't in the published record yet/);
});
test('every hub and hub 404 omits the pending correction contact and response commitment',async()=>{
  const index=await json('hubs/index.json');const estimates=await json('hubs/estimates-2026-10.json');
  const pages=[renderSittingIndex(index,'2026-10-10'),renderEstimates(estimates),...index.weeks.map(w=>renderSittingWeek(index,w,[],new Map(),'2026-10-10')),
    await hubPage('sitting','bad-week',async()=>index,[],new Map()),await estimatesPage('unknown',async()=>rounds,'2026-11-04',async()=>null,async()=>null)];
  for (const page of pages) assert.doesNotMatch(page.html,/Report a correction|48 hours|authorisation-corrections/);
});
test('the bills guard and public calendar use both reviewed years',async()=>{
  const next = JSON.parse(await readFile(new URL('../../scripts/hubs/sitting-2027.json',import.meta.url),'utf8'));
  const result = execFileSync('python3',['-c','import sys,json; sys.path.insert(0,"../scripts/vm"); import bills_guard; print(json.dumps(bills_guard.SITTING_RANGES))'],{encoding:'utf8'});
  assert.deepEqual(JSON.parse(result),[...calendar.periods,...next.periods].filter(w => w.refresh_bills).map(w => [w.start,w.end]));
  const hub = await json('hubs/index.json');
  const first = orderedWeeks(hub.weeks,'2026-12-22')[0];
  assert.equal(first.start,'2027-02-02');
  const page = renderSittingWeek(hub,first,[],new Map(),'2026-12-22');
  assert.match(page.html,/www\.pmc\.gov\.au\/resources\/parliamentary-sittings/);
  assert.doesNotMatch(page.html,/data-vote-table|Bill records updated|class="hub-jump sitting-links"/);
  assert.deepEqual(calendar.periods.filter(w => w.refresh_bills).map(w => w.houses),[['representatives','senate'],['representatives'],['senate'],['representatives','senate']]);
  assert.deepEqual(calendar.periods.map(w => w.senate_cutoff).filter(Boolean),['2026-10-14','2026-11-24']);
  for (const w of calendar.periods) assert.equal(new Date(w.start+'T00:00:00Z').getUTCDay(),1);
});
test('index puts current first, then upcoming and most recent past; bills entry uses Sydney time',()=>{
  const weeks = calendar.periods.map(w => deriveWeek(w,[],[],calendar.updated));
  assert.equal(orderedWeeks(weeks,'2026-10-14')[0].start,'2026-10-12');
  assert.equal(orderedWeeks(weeks,'2026-10-30')[0].start,'2026-11-16');
  assert.equal(orderedWeeks(weeks,'2026-12-01')[0].start,'2026-11-23');
  assert.equal(currentSittingPath(weeks,'2026-10-14'),'/sitting/2026-10-12');
  assert.deepEqual(sittingWeekLink(weeks,'2026-10-14'),{href:'/sitting/2026-10-12',label:'This sitting week · 12 Oct 2026'});
  assert.deepEqual(sittingWeekLink(weeks,'2026-10-30'),{href:'/sitting/2026-11-16',label:'Next sitting · 16 Nov 2026'});
  assert.deepEqual(sittingWeekLink(weeks,'2026-12-01'),{href:'/sitting/2026-11-23',label:'Last sitting · 23 Nov 2026'});
  assert.deepEqual(sittingWeekLink([],'2026-12-01'),{href:'/sitting',label:'Sitting weeks'});
  assert.equal(sydneyDay(new Date('2026-10-11T14:00:00Z')),'2026-10-12');
  const page = renderSittingIndex({...calendar,weeks},'2026-10-14');
  assert.ok(page.html.indexOf('/sitting/2026-10-12') < page.html.indexOf('/sitting/2026-09-14'));
});
test('latest records skip unfilled and future weeks without changing the calendar or its structured list',()=>{
  const empty = {...fixtureWeek,start:'2026-11-23',end:'2026-11-26',bills:[],divisions:[]};
  const upcoming = {...empty,start:'2027-02-02',end:'2027-02-04'};
  const index = {...data,weeks:[empty,fixtureWeek,upcoming]};
  for (const today of ['2026-10-13','2026-11-23','2026-12-26']) {
    const page = renderSittingIndex(index,today);
    assert.match(page.html,/Latest records/);
    assert.ok(page.html.indexOf('/sitting/2026-10-12#divisions') < page.html.indexOf('class="ui-list hub-weeks"'));
    assert.match(page.html,/href="\/sitting\/2026-10-12#divisions">2 divisions/);
    assert.match(page.html,/href="\/sitting\/2026-10-12#bills">2 bills/);
    assert.doesNotMatch(page.html,/#senate-video|2026-11-23#|2027-02-02#/);
    assert.equal(page.jsonLd['@graph'][0].numberOfItems,3);
  }
  assert.doesNotMatch(renderSittingIndex(index,'2026-10-01').html,/Latest records/);
});
test('section links reflect the week and its video coverage, with onward navigation below the records',()=>{
  const week = {...fixtureWeek,bills:fixtureWeek.bills.slice(0,1)};
  const videos = [{id:'qtFixture12',kind:'question_time',chamber:'senate',date:'2026-10-12',title:'Question Time'}];
  const index = {...data,weeks:[week]};
  const html = rawSittingWeek(index,week,people,slugs,'2026-10-16',{},{},videos).html;
  for(const [id,label] of [['bills','1 bill'],['divisions','2 divisions'],['senate-video','1 video'],['sitting-next','Other weeks']]){
    assert.ok(html.includes(`href="#${id}">${label}</a>`));
    assert.ok(html.indexOf(`href="#${id}"`) < html.indexOf('id="bills"'));
    assert.equal(html.split(`id="${id}"`).length,2);
  }
  assert.ok(html.indexOf('id="sitting-next"') > html.indexOf('id="divisions"'));
  assert.match(renderSittingIndex(index,'2026-10-16',{},videos).html,/href="\/sitting\/2026-10-12#senate-video">1 video/);
  const partial = renderSittingWeek(index,{...week,divisions:[]},people,slugs,'2026-10-16').html;
  assert.match(partial,/href="#bills"/);
  assert.doesNotMatch(partial,/href="#divisions"|href="#senate-video"/);
});
test('repeated stages identify the division, bill and recorded question on sitting pages only',()=>{
  const row = {name:'BILLS - Example Bill 2026; Second Reading',title:'Second reading',date:'2026-10-13',house:'senate',question:'The question is that the amendment be agreed to.'};
  const divisions = [1,2].map(n=>({...row,slug:`division-federal-senate-oa-2026-10-13-${n}`}));
  const html = renderSittingWeek(data,{...fixtureWeek,divisions},people,slugs,'2026-10-16').html;
  for (const n of [1,2]) assert.ok(html.includes(`Division ${n} · Example Bill 2026 · The question is that the amendment be agreed to.`));
  assert.doesNotMatch(html,/BILLS - Example|Example Bill 2026; Second Reading/);
  const caption = divisionTableConfig({},'Divisions','sitting').primaryLinkCaption;
  const original = {...row,title:'Example Bill 2026; Second Reading, 13 Oct 2026',url:'https://theyvoteforyou.org.au/divisions/senate/2026-10-13/6'};
  assert.equal(caption(original,'/doc/division-federal-senate-10748'),`Division 6 · ${row.question}`);
  assert.equal(caption({...original,url:''},'/doc/division-federal-senate-10748'),row.question);
  assert.equal(caption({},'/doc/division-federal-senate-10748'),'');
  assert.ok(caption({...row,question:'word '.repeat(500)},'/doc/division-example').length<=141);
  assert.equal(divisionTableConfig({bill:'fixture'}).primaryLinkCaption,undefined);
  const unsafe = {...divisions[0],question:'The question is <img src=x onerror=bad>.'};
  const text = renderSittingWeek(data,{...fixtureWeek,divisions:[unsafe]},people,slugs,'2026-10-16').html;
  assert.match(text,/The question is &lt;img src=x onerror=bad&gt;/);
  assert.doesNotMatch(text,/<img src=x/);
});
test('recent money windows exclude undated, future and duplicate notices, and keep the largest three',()=>{
  const window = recentWindow('2026-10-03T10:00:00Z');
  assert.deepEqual(window,{start:'2025-10-04',end:'2026-10-03'});
  const rows = [1,2,3,4].map(n => ({id:String(n),date:'2026-10-03',value:n}));
  const kept = recentRecords([...rows,rows[0],{id:'future',date:'2026-10-04',value:100},{id:'old',date:'2025-10-03',value:100},{id:'missing',value:100}],window,'date','value');
  assert.equal(kept.count,4);assert.equal(kept.total,10);assert.deepEqual(kept.largest.map(r => r.id),['4','3','2']);
});
test('estimates config renders all committees, dates, portfolio fallback, agency links and sourced money',async()=>{
  const config = JSON.parse(await readFile(new URL('../../scripts/hubs/estimates-2026-10.json',import.meta.url),'utf8'));
  const estimates = await json('hubs/estimates-2026-10.json');
  const page = renderEstimates(estimates);
  assert.equal(config.fetch.status,200);assert.equal(config.committees.length,8);
  for (const text of ['26 Oct 2026','27 Oct 2026','28 Oct 2026','29 Oct 2026','Group A','Group B','Environment and Communications','Finance and Public Administration','Economics','Agencies are listed by portfolio allocation','AusTender','GrantConnect']) assert.ok(page.html.includes(text),text);
  assert.match(page.html,/href="\/subject\/agency\/a-[a-f0-9]{20}"/);
  assert.match(page.html,/Published \d+ \w+ 2026/);assert.match(page.html,/Agreement \d+ \w+ 2026/);
  assert.equal(page.jsonLd['@graph'][0]['@type'],'Event');
  assert.equal(page.jsonLd['@graph'][1]['@type'],'ItemList');
  assert.match(page.html,/<summary>Largest recorded awards, by value<\/summary>/);
  assert.doesNotMatch(page.html,/<summary>[^<]*\b(top|best)\b/i);
  const published = structuredClone(estimates);published.committees[0].program={source_url:config.source_url,agencies:[published.agencies[0].name]};
  assert.ok(renderEstimates(published).html.includes('Published hearing program'));
});
test('estimates defines both financial windows once and reports zero grants as a period count',async()=>{
  const estimates = await json('hubs/estimates-2026-10.json');
  const html = renderEstimates(estimates).html;
  assert.equal((html.match(/Period covered:/g)||[]).length,1);
  assert.ok(html.includes(`contracts published ${shortDate(estimates.contractWindow.start)} – ${shortDate(estimates.contractWindow.end)}; grants agreed ${shortDate(estimates.grantWindow.start)} – ${shortDate(estimates.grantWindow.end)}`));
  const empty = estimates.agencies.find(a=>a.grants.count===0);
  assert.ok(empty);
  const row = html.slice(html.indexOf(`<h4><a href="/subject/agency/${empty.id}"`)).split('</article>')[0];
  assert.match(row,/<dt>Grants<\/dt><dd>No grants in this period<\/dd>/);
  assert.doesNotMatch(html,/<dt>Grants<\/dt><dd>0 · \$0|<dt>Recent /);
  for (const a of estimates.agencies) {
    for (const r of a.contracts.largest) assert.ok(r.published.slice(0,10)>=estimates.contractWindow.start && r.published.slice(0,10)<=estimates.contractWindow.end);
    for (const r of a.grants.largest) assert.ok(r.date.slice(0,10)>=estimates.grantWindow.start && r.date.slice(0,10)<=estimates.grantWindow.end);
  }
});
test('hubs have their own sitemap type, record lastmods, canonical links and llms entries',async()=>{
  const index = await json('hubs/index.json');const manifest=await json('crawl/manifest.json');
  const estimates = await json('hubs/estimates-2026-10.json');
  assert.equal(index.pages.find(p=>p.path==='/estimates/2026-10').lastmod,latest([estimates.updated,estimates.contractUpdated,estimates.grantUpdated,'2026-10-29']));
  assert.equal(manifest.counts.hubs,index.pages.length);assert.equal(manifest.lastmodFallbacks.hubs,0);
  const body=await readFile(new URL('crawl/sitemaps/hubs-1.xml',root),'utf8');
  for (const p of index.pages) assert.ok(body.includes(`<loc>https://opax.com.au${p.path}</loc><lastmod>${p.lastmod}</lastmod>`));
  assert.match(sitemapFiles({hubs:[{path:'/sitting/2026-10-12',lastmod:fixtureWeek.lastmod}]}).files[0].body,/<lastmod>2026-10-15/);
  const llms=await readFile(new URL('crawl/llms.txt',root),'utf8');assert.match(llms,/https:\/\/opax.com.au\/sitting\)/);assert.match(llms,/https:\/\/opax.com.au\/estimates\)/);
});

test('bad weeks return a real 404 with noindex; hubs keep SSR and remove SPA startup scripts',async()=>{
  const {default:worker}=await compile('../src/index.ts');
  const previous=globalThis.HTMLRewriter;
  globalThis.HTMLRewriter=class {on(){return this;} transform(r){return r;}};
  const env={COMMUNITY_ORIGIN:'https://opax.com.au',ASSETS:{async fetch(req){const p=new URL(req.url).pathname;try{return new Response(await readFile(new URL(p==='/'?'index.html':p.slice(1),root)),{headers:{'content-type':p.endsWith('.json')?'application/json':'text/html'}});}catch{return new Response('Not found',{status:404});}}}};
  try {
    for (const path of ['/sitting/2026-10-13','/sitting/2026-02-31','/sitting/not-a-week','/sitting/2026-10-12/extra','/estimates/unknown']) {
      const response=await worker.fetch(new Request('https://opax.com.au'+path),env,{});
      assert.equal(response.status,404,path);assert.equal(response.headers.get('x-robots-tag'),'noindex');
    }
    const index=await json('hubs/index.json');
    assert.equal((await hubPage('sitting','2026-10-12',async()=>index,[],new Map())).status,200);
    const estimates=await json('hubs/estimates-2026-10.json');
    assert.doesNotMatch(renderEstimates(estimates).html,/\/subject\/(person|donor)\//);
    const source=await readFile(new URL('../src/index.ts',import.meta.url),'utf8');
    assert.match(source,/route.kind === 'hub'\) rewriter.on\('script\[src\]'/);
    assert.match(source,/main#main/);
  } finally {globalThis.HTMLRewriter=previous;}
});
test('hubs carry the breadcrumb, one dated source line per records block, and the shared link and type rules',async()=>{
  const page = renderSittingWeek(data,fixtureWeek,people,slugs);
  assert.match(page.html,/^<nav class="crumbs prerender-crumbs"[^>]*>[\s\S]*href="\/sitting">Sitting weeks<\/a>[\s\S]*aria-current="page"><svg[^]*?<span class="crumb-label">12 Oct 2026 – 15 Oct 2026<\/span>/);
  assert.match(page.html,/<div class="ui-page-head"><h1>[^<]+<\/h1><p class="ui-page-meta">House of Representatives and Senate<\/p>/);
  // The shared table contains its own section; inspect each complete hub block.
  const sections = page.html.split(/<section class="(?:ui-section )?hub-section"[^>]*>/).slice(1);
  assert.equal(sections.length,2);
  for (const section of sections) {
    const lines = section.match(/<span class="ui-source-text">[^]*?<\/span><\/span>/g)||[];
    assert.equal(lines.length,1);assert.match(lines[0],/\d{1,2} \w{3} \d{4}/);
  }
  assert.doesNotMatch(page.html,/hub-pills|hub-cutoff|hub-trail|ui-tag|<footer/);
  const estimates = renderEstimates(await json('hubs/estimates-2026-10.json')).html;
  assert.equal((estimates.match(/class="ui-pop ui-source"/g)||[]).length,2);
  assert.equal((estimates.match(/not payments/g)||[]).length,1);
  assert.match(estimates,/<nav class="hub-toc"[^>]*>[\s\S]*href="#group-A"/);
  assert.doesNotMatch(estimates,/\$\d{1,3}(,\d{3}){2,}|ui-tag|hub-cutoff/);
  const css = await readFile(new URL('../public/hubs.css',import.meta.url),'utf8');
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g,''),/--bills-|max-width: 960px|font-size|font: \d|border-left|--space-\d|--line\b/);
});

test('bill source date stays with retained snapshot while the corpus advances',async()=>{
  const index = await json('hubs/index.json');
  const bills = await json('bills/index.json');
  assert.equal(index.billUpdated,bills.generated_at.slice(0,10));
  const html = renderSittingWeek({...data,snapshotDate:'2026-10-10'},fixtureWeek,people,slugs).html;
  const billSection = html.match(/<h2[^>]*>Bills introduced[\s\S]*?<\/section>/)[0];
  assert.match(billSection,/Updated 4 Oct 2026/);
  assert.doesNotMatch(billSection,/Updated 10 Oct 2026/);
  assert.ok(html.includes('Bill records updated 4 Oct 2026. Later changes may be missing.'));
});
