import { JSDOM } from 'jsdom';
import test from 'node:test';
import assert from 'node:assert/strict';
import {grantComparisons,speechPairs,newest,safeSource,partyLabelHTML,statusLabelHTML,sourceLineHTML,billRowHTML,declarationRowHTML,industryGroups,mapSpan,mapSourceHTML,coverageLineHTML,billsSourceHTML,declarationsSourceHTML,sourceFreshness} from '../public/home-data.js';
import {readFileSync} from 'node:fs';
test('recent lists use recording dates, retain ties, and exclude undated entries',()=>{
 const rows=[{id:1,date:'2026-09-01'},{id:2,date:'2026-09-19'},{id:3,date:'2026-09-19'},{id:4},{id:5,date:'2026-08-01'}];
 assert.deepEqual(newest(rows,'date',3).map(r=>r.id),[2,3,1]);
 assert.equal(rows[0].id,1);
});
test('source links cannot execute script or open unsupported URL schemes',()=>{
 assert.equal(safeSource('javascript:alert(1)'),null);
 assert.equal(safeSource('data:text/html,test'),null);
 assert.equal(safeSource('https://www.aph.gov.au/register'),'https://www.aph.gov.au/register');
});
test('the deployment excludes the workbench',()=>{
 const ignore=readFileSync(new URL('../public/.assetsignore',import.meta.url),'utf8');
 assert.match(ignore,/^\/ui-workbench\.\*$/m);
});
// The homepage keeps no copy: home-data.js passes on labels.js, as app.js and the electorate pages use it.
const shared=await import('../public/labels.js');
test('the homepage labels and source line are the shared module\'s',()=>{
 assert.doesNotMatch(readFileSync(new URL('../public/home-data.js',import.meta.url),'utf8'),/SOURCE_GLYPH|PARTY_NAMES|PARTY_MAP|<details class="ui-pop/);
 const appLabels={partyChipHTML:shared.partyLabelHTML,statusLabelHTML:shared.statusLabelHTML,sourceLineHTML:shared.sourceLineHTML};
 for(const party of ['Labor','Liberal','Nationals','LNP','Greens','One Nation','Independent','JLN',"Australia's Voice",'Not recorded','',null]) assert.equal(partyLabelHTML(party),appLabels.partyChipHTML(party),String(party));
 for(const [word,tone] of [['Before parliament','active'],['Passed','done'],['Lapsed',undefined],['','done']]) assert.equal(statusLabelHTML(word,tone),appLabels.statusLabelHTML(word,tone));
 const opts=[{},{updated:'2026-10-03',source:'AEC annual returns',state:'totals are a floor',originals:[{label:'AEC Transparency Register',href:'https://transparency.aec.gov.au/'},{label:'Funding records',href:'/money/receipts'},{label:'x',href:'//evil.example'},{href:'javascript:alert(1)'}],asAt:'Financial years 1998–99 to 2025–26.',notes:['<b>a</b>',''],licence:'CC BY 4.0'},{updated:'2026-10-04T16:27:54+00:00',source:'Parliament <of> Australia'}];
 for(const o of opts) assert.equal(sourceLineHTML(o),appLabels.sourceLineHTML(o));
});
test('bill rows lead with a status label and the introduction date',()=>{
 const html=billRowHTML({key:'au-federal-r1',title:'Long',short_title:'A <Bill> 2026',status:'before_parliament',introduced:'2026-09-17',portfolio:'Health',jurisdiction:'federal'});
 assert.match(html,/<span class="ui-status" data-tone="active">Before parliament<\/span> <span>Introduced <time datetime="2026-09-17">17 Sep 2026<\/time><\/span>/);
 assert.match(html,/href="\/bill\/au-federal-r1">A &lt;Bill&gt; 2026<\/a>/);
 assert.match(html,/<p class="hp-row-detail">Health<\/p>/);
 assert.match(billRowHTML({key:'d',title:'Draft',status:'exposure_draft',introduced:'2026-08-01'}),/data-tone="draft">Exposure draft<\/span> <span>Released/);
 assert.match(billRowHTML({key:'q',title:'Q',status:'second_reading',introduced:'2026-08-01',jurisdiction:'qld'}),/data-tone="ended">Second reading<\/span> <span>Introduced .* · Queensland/);
 // A dead bill's exact ending, when the export names one, in place of "Lapsed".
 assert.match(billRowHTML({key:'r',title:'R',status:'lapsed',ended:'removed',ended_label:'Removed from the Notice Paper',introduced:'2017-10-23'}),/data-tone="ended">Removed from the Notice Paper<\/span> <span>Introduced/);
 assert.match(billRowHTML({key:'l',title:'L',status:'lapsed',introduced:'2017-10-23'}),/data-tone="ended">Lapsed<\/span>/);
});
test('declaration rows: official portraits only, the party from the roster, the register one tap away',()=>{
 const item={name:'Chris Bowen',description:'Two "tickets"',bucket:'gifts',kind:'addition',date:'2026-10-07',url:'https://www.aph.gov.au/register'};
 const parties=new Map([['chris bowen','Labor']]);
 const html=declarationRowHTML(item,{photos:{'chris bowen':'10060'},parties});
 assert.match(html,/<img class="hp-portrait" src="\/photos\/10060.webp" alt=""/);
 assert.match(html,/party-alp/);
 assert.match(html,/“Two &quot;tickets&quot;”/);
 // Each dot travels with the part after it (.hp-row-detail spans never wrap inside).
 assert.match(html,/Gift <span>· recorded <time datetime="2026-10-07">7 Oct 2026<\/time><\/span> <span>· <a href="https:\/\/www.aph.gov.au\/register" rel="noopener" target="_blank" aria-label="Register entry for Chris Bowen">Register<\/a><\/span><\/p>/);
 assert.doesNotMatch(html,/↗/,'one ↗ per block at most, none per row');
 // A Commons portrait needs its credit beside it, so the row shows the blank circle.
 assert.match(declarationRowHTML(item,{photos:{'chris bowen':'wd-Q1'},parties}),/<span class="hp-portrait" aria-hidden="true"><\/span>/);
 const removed=declarationRowHTML({...item,kind:'deletion',url:'javascript:alert(1)'});
 assert.match(removed,/<span class="ui-status" data-tone="ended">Removed<\/span> Gift/);
 assert.doesNotMatch(removed,/javascript:|Register/);
 assert.doesNotMatch(removed,/ui-party/);
});
test('the map chips come from the export: industries by donors in the map, largest first',()=>{
 const money=JSON.parse(readFileSync(new URL('../public/graph/money.json',import.meta.url),'utf8'));
 const groups=industryGroups(money);
 const donors=money.nodes.filter(n=>n.kind==='donor');
 assert.equal(groups.reduce((sum,g)=>sum+g.count,0),donors.length);
 assert.equal(new Set(groups.map(g=>g.key)).size,groups.length);
 assert.ok(!groups.some(g=>g.key==='parties'),'party nodes are not an industry');
 for(let i=1;i<groups.length;i++) assert.ok(groups[i-1].count>=groups[i].count);
 assert.match(groups[0].label,/^[A-Z]/);
 assert.equal(mapSpan({coverage:'financial years 1998-99 to 2025-26'}),'1998–99 to 2025–26');
 assert.match(mapSpan(money.meta),/^\d{4}–\d{2} to \d{4}–\d{2}$/);
 assert.equal(mapSpan({}),'');
 const line=mapSourceHTML(money.meta);
 assert.match(line,new RegExp(`Updated ${money.meta.generated.slice(8,10).replace(/^0/,'')} [A-Z][a-z]{2} ${money.meta.generated.slice(0,4)}`));
 assert.match(line,/AEC annual returns/);
 assert.match(line,/href="https:\/\/transparency.aec.gov.au\/"/);
});
// "Updated" is an export date: the day the file last changed. A paused source has not been checked since it was
// refused, so its line never says "checked": it reads "Last changed <date>", and its sheet says why it is paused
// and when the site was last refreshed.
test('a paused source reads as "Last changed" on the line and keeps its reason in the sheet',()=>{
 const money=JSON.parse(readFileSync(new URL('../public/graph/money.json',import.meta.url),'utf8'));
 const refresh={checked_at:'2026-11-09T19:10:54+00:00',source_access:{bills:{status:'paused',host:'parlinfo.aph.gov.au',reason:'HTTP 403 verified 2026-10-10; permission requested'},interests_federal:{status:'paused',host:'www.aph.gov.au',reason:'HTTP 403'}}};
 assert.deepEqual(sourceFreshness(null,['bills']),{state:'',dateLabel:'Updated',facts:[]});
 assert.deepEqual(sourceFreshness(refresh,['nsw']),{state:'',dateLabel:'Updated',facts:[['Site refreshed','9 Nov 2026']]});
 assert.equal(sourceFreshness(refresh,['bills']).dateLabel,'Last changed');
 const bills=billsSourceHTML({generated_at:'2026-10-04T16:27:54+00:00',bills:[]},refresh);
 assert.match(bills,/Last changed 4 Oct 2026 · <span class="ui-source-name">Parliament of Australia<\/span>/);
 assert.doesNotMatch(bills,/source paused|ui-source-state|data-state|checked 4 Oct/i);
 assert.match(bills,/<dt>Site refreshed<\/dt><dd>9 Nov 2026<\/dd>/);
 assert.match(bills,/<dt>Source check<\/dt><dd>parlinfo\.aph\.gov\.au: paused, HTTP 403 verified 2026-10-10; permission requested\. Entries shown are retained from the last successful read, not a current check\.<\/dd>/);
 assert.doesNotMatch(billsSourceHTML({generated_at:'2026-10-04',bills:[]}),/Last changed|Last checked|Site refreshed/);
 assert.match(billsSourceHTML({generated_at:'2026-10-04',bills:[]}),/Updated 4 Oct 2026/);
 const declared=declarationsSourceHTML({generated:'2026-10-18',source:'Registers'},refresh);
 assert.match(declared,/Last changed 18 Oct 2026/);assert.doesNotMatch(declared,/Last checked/);assert.doesNotMatch(declared,/source paused/);assert.match(declared,/www\.aph\.gov\.au: paused, HTTP 403\./);
 assert.match(declarationsSourceHTML({generated:'2026-10-18'},{checked_at:'2026-11-09T19:10:54+00:00',source_access:{}}),/Updated 18 Oct 2026/);
 const map=mapSourceHTML(money.meta,refresh);
 assert.match(map,/totals are a floor/);assert.match(map,/<dt>Site refreshed<\/dt><dd>9 Nov 2026<\/dd>/);assert.doesNotMatch(map,/source paused|Last checked|Last changed/);
 const hostile=billsSourceHTML({generated_at:'2026-10-04',bills:[]},{source_access:{bills:{status:'paused',host:'<b>x</b>',reason:'<script>'}}});
 assert.doesNotMatch(hostile,/<b>|<script>/);
});
test('the footer coverage line is dated, and only the link survives a failed read',()=>{
 const corpus=JSON.parse(readFileSync(new URL('../public/corpus.json',import.meta.url),'utf8'));
 const line=coverageLineHTML(corpus);
 assert.match(line,new RegExp(`^${corpus.collected_speeches.toLocaleString('en-AU')} speeches and [\\d,]+ donation records, as at \\d{1,2} [A-Z][a-z]{2} \\d{4} · <a href="/stats">Sources and coverage</a>$`));
 assert.equal(coverageLineHTML(null),'<a href="/stats">Sources and coverage</a>');
 assert.equal(coverageLineHTML({version:'2026-10-09',collected_speeches:1,sources:[]}),'<a href="/stats">Sources and coverage</a>');
});
// The dated lead, research actions and source-backed record sections.
const home=readFileSync(new URL('../public/home.html',import.meta.url),'utf8');
const main=home.slice(home.indexOf('<main'),home.indexOf('</main>'));
test('the briefing leads into search, past editions and the existing sourced record sections',()=>{
 assert.equal((main.match(/class="hp-research"|class="hp-section[ "]/g)||[]).length,8);
 assert.ok(main.indexOf('id="hp-lead"') < main.indexOf('id="hp-search-panel"'));
 assert.match(main, /id="hp-search-panel"[^>]*role="search"[^]*?name="view" value="search"/);
 assert.match(main, /id="hp-ask-open" href="\/ask" aria-controls="hp-ask" aria-expanded="false"/);
 assert.match(main, /<div id="hp-ask" hidden>[^]*?id="hp-question"[^]*?<button class="brief-submit">Ask OPAX/);
 assert.match(main, /href="\/chat"/);
 assert.match(main, /id="quote-early"[^>]+href="\/doc\/speech-1571703" hidden/);
 assert.match(main, /id="quote-late"[^>]+href="\/doc\/speech-1635640"/);
 assert.match(main, /id="hp-recent"/);
 // What is current comes before the two lists whose sources are paused.
 assert.ok(main.indexOf('class="hp-section hp-today"')>0 && main.indexOf('class="hp-section hp-today"')<main.indexOf('class="hp-section hp-latest"'));
 assert.doesNotMatch(main,/→/);
 for(const arrow of main.matchAll(/<a [^>]*>[^<]*(?:<span[^>]*>)?↗/g)) assert.match(arrow[0],/href="https?:\/\//,'↗ only on links that leave OPAX');
 assert.doesNotMatch(main,/hp-spotlight|hp-ency|hp-indexed|hp-coverage|hp-topic-list/);
 assert.equal((main.match(/data-accent=/g)||[]).length,1,'one accent per view');
 for(const id of ['hp-map-source','hp-votes-source','hp-featured-source','hp-bills-source','hp-declared-source']) assert.match(main,new RegExp(`id="${id}"><details class="ui-pop ui-source"[^]*?Updated \\d{1,2} [A-Z][a-z]{2} \\d{4}`));
 assert.match(home,/<link rel="stylesheet" href="\/ui-source\.css\?v=[\w]+"/);
 assert.match(home,/<script src="\/ui-source\.js\?v=[\w]+" defer><\/script>/);
});

test('the home title is the first line of its block, with no status lines above it to fill or reserve',()=>{
 assert.match(main,/<div class="hp-purpose">\s*<h1 id="hp-title">The daily briefing<\/h1>/);
 assert.doesNotMatch(home,/hp-sitting|hp-most-divided/);
 for (const file of ['home.js','home-data.js','home.css']) {
  const text=readFileSync(new URL(`../public/${file}`,import.meta.url),'utf8');
  assert.doesNotMatch(text,/hp-sitting|hp-most-divided|sitting-days\.json|hubs\/index\.json/,file);
 }
});

test('the home page ships its declaration rows in the same shape the script redraws, each dot inside the part after it',()=>{
 const home=readFileSync(new URL('../public/home.html',import.meta.url),'utf8');
 const details=[...home.matchAll(/<p class="hp-row-detail">(.*?)<\/p>/g)].map(m=>m[1]).filter(d=>/recorded/.test(d));
 assert.ok(details.length,'the home page carries declaration rows');
 for (const detail of details) {
  assert.doesNotMatch(detail,/ · </,'no dot stands outside a part, where a wrapped line could end in it');
  assert.match(detail,/ <span>· recorded <time /);
 }
});

test('every month in the homepage grant comparison has ranked awards and a record link',()=>{
 const file=JSON.parse(readFileSync(new URL('../public/social/grants-largest.json',import.meta.url),'utf8'));
 const periods=grantComparisons(file);
 assert.equal(periods.length,Object.keys(file.months).length);
 assert.equal(periods[0].key,file.latest);
 for(const p of periods) {
   assert.equal((p.html.match(/<meter /g)||[]).length,3);
   for(const g of file.months[p.key].slice(0,3)) assert.ok(p.html.includes(encodeURIComponent(g.recipientId)+'?award='+g.id));
   assert.ok(p.href.endsWith('largest='+p.key));
 }
 const bad=structuredClone(file);
 bad.months[file.latest][1].id='GA1"><img src=x>';
 assert.ok(!grantComparisons(bad).some(p=>p.key===file.latest));
 const name=structuredClone(file);
 name.months[file.latest][1].recipient='<script>';
 assert.match(grantComparisons(name)[0].html,/&lt;script&gt;/);
});

test('only complete pairs of reviewed Hansard quotations can be compared',()=>{
 const pairs=speechPairs(JSON.parse(readFileSync(new URL('../public/social/speeches.json',import.meta.url),'utf8')));
 assert.ok(pairs.length>=2);
 assert.ok(pairs.some(p=>p.recent.slug==='speech-1635640' && p.earlier.slug==='speech-1571703'));
 const pair=pairs[0];
 assert.deepEqual(speechPairs({speeches:[null,{...pair,personId:'../other'},{...pair,recent:{...pair.recent,excerpt:null}},{...pair,earlier:{...pair.earlier,slug:'x'}}]}),[]);
});

test('the homepage and setup guide link directly to the two OPAX directory listings',()=>{
 const doc=new JSDOM(home).window.document;
 const guide=new JSDOM(readFileSync(new URL('../public/mcp.html',import.meta.url),'utf8')).window.document;
 const cards=doc.querySelectorAll('.hp-assistants a.assistant-card');
 assert.equal(cards.length,2);
 assert.ok(doc.querySelector('.hp-assistants a[href="/mcp"]'));
 for(const [name,url] of [
  ['Claude','https://claude.ai/plugins/id/plugin_01RA3Q4Ljbin8iQ7UvAacLnf?via=directory'],
  ['ChatGPT','https://chatgpt.com/plugins/plugin_asdk_app_6af93fa4d3d8819189672a08fa821a5c'],
 ]){
  const card=doc.querySelector('.assistant-'+name.toLowerCase());
  assert.equal(card.href,url);
  assert.ok(guide.querySelector('a[href="'+url+'"]'));
  const logo=card.querySelector('img');
  assert.equal(logo.alt,name);
  assert.ok(logo.src.startsWith('/connectors/'));
  const image=readFileSync(new URL('../public'+logo.src,import.meta.url),'utf8');
  assert.match(image,/<svg /);
  assert.doesNotMatch(image,/<script|<foreignObject|onload=|href="https?:/i);
 }
});
