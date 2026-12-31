import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const source = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const declaredPage = runInNewContext(source.slice(source.indexOf('function declaredPage('), source.indexOf('async function renderDeclaredPage(')) + ';declaredPage', { DECLARED_BUCKET_LABELS: { gifts: 'Gift', travel: 'Sponsored travel or hospitality' } });
const parties = new Map([['jane doe', 'Labor'], ['john smith', 'Liberal']]);
const rows = Array.from({length: 45}, (_, id) => ({id, name: id % 2 ? 'Jane Doe' : 'John Smith', bucket: id % 2 ? 'gifts' : 'travel', description: 'Café event', ties: [{organisation: 'Example Company'}]}));
test('declaration pages cover the matching set once, with safe bounds', () => {
 assert.equal(declaredPage(rows, parties).items.length, 20);
 assert.equal(declaredPage(rows, parties, {page: 2}).items[0].id, 20);
 assert.equal(declaredPage(rows, parties, {page: 999}).items.length, 5);
 assert.equal(declaredPage(rows, parties, {page: 'invalid'}).page, 1);
 assert.equal(declaredPage(rows, parties, {page: -3}).page, 1);
});
test('declaration search and filters combine before pagination', () => {
 const result = declaredPage(rows, parties, {q: 'JANE cafe example', party: 'Labor', category: 'gifts', person: 'Jane Doe', page: 2});
 assert.equal(result.pages, 2);
 assert.equal(result.items.length, 2);
 assert.ok(result.items.every(item => item.name === 'Jane Doe'));
 assert.equal(declaredPage(rows, parties, {q: 'hospitality'}).pages, 2);
});
test('unmatched declaration search returns an empty first page', () => {
 const result = declaredPage(rows, parties, {q: 'missing', page: 10});
 assert.equal(result.items.length, 0);
 assert.equal(result.page, 1);
 assert.equal(result.pages, 1);
});

test('the register ID takes precedence over names, and survives narrowing and paging', () => {
 const items = rows.map((r,i)=>({...r,name:'Alex Example',person_id:i%2?'101':'aph_77'}));
 const opts = {pid:'aph_77',person:'Older Display Name',q:'Café',category:'travel'};
 const first = declaredPage(items, parties, opts);
 const next = declaredPage(items, parties, {...opts,page:2});
 assert.equal(first.pages,2);
 assert.equal(next.items.length,3);
 assert.ok([...first.items,...next.items].every(item=>item.person_id==='aph_77'));
 assert.equal(declaredPage(items, parties, {pid:'missing',person:'Alex Example'}).items.length,0);
 assert.equal(declaredPage(rows, parties, {pid:'101',person:'Jane Doe'}).items.length,0);
});

test('only changes for the held register are linked, and a missing list is distinct from a list with no match', () => {
 const start = source.indexOf('function recentInterestLinkHTML(');
 assert.notEqual(start,-1);
 const render = runInNewContext(source.slice(start,source.indexOf('\n}\n',start)+3)+';recentInterestLinkHTML',{
  URLSearchParams,esc:v=>String(v).replaceAll('&','&amp;'),fmtDate:String,
 });
 const data = {name:'A & B'};
 const rows = [{person_id:'101',name:'A & B'}, {person_id:'aph_77',name:'A & B'}];
 const html = render(data,'101',{items:rows,meta:{generated:'2026-10-18'}});
 assert.match(html,/View 1 recent change</);
 assert.match(html,/person=A\+%26\+B&amp;pid=101/);
 assert.match(html,/2026-10-18/);
 const none = render(data,'other',{items:rows});
 assert.doesNotMatch(none,/href=|Try again/);
 assert.match(none,/recent/i);
 const error = render(data,'101',null);
 assert.match(error,/Try again/);
 assert.doesNotMatch(error,/href=|No changes/);
});

test('a failed or malformed recent list can be fetched again without reloading the profile', async () => {
 const results=[new Response(null,{status:503}),Response.json({}),Response.json({items:[]})];
 const load=runInNewContext(source.slice(source.indexOf('let recentInterestsPromise'),source.indexOf('function partyMapForRoster('))+';loadRecentInterests',{
  fetch:async()=>results.shift(),
 });
 assert.equal(await load(),null);
 assert.equal(await load(),null);
 assert.equal((await load()).items.length,0);
 assert.equal((await load()).items.length,0);
});

test('the profile keeps its original and full counts through retry, and distinguishes a Queensland snapshot', async () => {
 const {JSDOM}=await import('jsdom');
 const registerTables=await import('../public/register-tables.js');
 const dom=new JSDOM('<main></main>');
 const document=dom.window.document, sections=document.querySelector('main');
 const profile={name:'Alex Example',source_url:'https://example.org/register',total:1, jurisdiction:'federal',
  buckets:{gifts:{count:1,items:[{description:'Conference',kind:'addition'}]}},alterations:{added:1,deleted:0}};
 const lists=[null,{items:[{person_id:'101',name:profile.name}]}];
 const code=source.slice(source.indexOf('function recentInterestLinkHTML('),source.indexOf('let interestsTiesPromise'));
 const render=runInNewContext(code+';renderPersonInterests',{
  document,URLSearchParams,esc:String,fmtDate:String,safeUrl:String,currentSubjectKey:'person',
  registerTablesReady:Promise.resolve(),registerTables:{...registerTables,hydrateRegisterTables:()=>{}},
  growthModules:{publicOrganisationTies:()=>[]},sourceLineHTML:()=>'',loadRecentInterests:async()=>lists.shift(),
  fetch:async path=>Response.json(path==='/interests/index.json'?{people:{101:{},'n-example':{}}}:path.startsWith('/api/')?null:profile),
 });
 try {
  await render(profile.name,'101',sections);
  await new Promise(setImmediate);
  assert.match(sections.querySelector('.interests-summary').textContent,/1 addition/);
  assert.equal(sections.querySelector('.interests-shown a').href,profile.source_url);
  assert.ok(sections.querySelector('table'));
  assert.equal(sections.querySelector('a[href^="/declared"]'),null);
  sections.querySelector('.person-register-updates button').click();
  await new Promise(setImmediate);
  assert.equal(sections.querySelector('.person-register-updates a').textContent,'View 1 recent change');
  for(const [jurisdiction,alterations,message] of [
   ['qld',{added:0,deleted:0},/Queensland register snapshot/],
   ['federal',{added:0,deleted:0},/No changes shown in this snapshot/],
   ['federal',undefined,/Change counts unavailable/],
  ]){
   sections.replaceChildren();
   Object.assign(profile,{jurisdiction,alterations});
   profile.buckets.gifts.items[0].kind='statement';
   await render(profile.name,jurisdiction==='qld'?'n-example':'101',sections);
   assert.match(sections.querySelector('.interests-summary').textContent,message);
   assert.equal(sections.querySelector('.person-register-updates'),null);
   assert.equal(sections.querySelector('.interests-shown a').href,profile.source_url);
  }
 } finally { dom.window.close(); }
});

test('restoring page two with an empty search keeps its page, and clearing an active search keeps its register', async () => {
 const items=rows.map(r=>({...r,name:'Alex Example',person_id:'101'}));
 const elements={}, routes=[];
 const $=id=>elements[id]??={value:'',innerHTML:''};
 const render=runInNewContext(source.slice(source.indexOf('function declaredPage('),source.indexOf('// Declared interests on person pages:'))+';renderDeclaredPage',{
  $,URLSearchParams,showPageLoader:()=>{},clearPageLoader:()=>{},growthModulesReady:Promise.resolve(),
  loadRecentInterests:async()=>({items}),loadParliamentarians:async()=>[],loadPhotoMap:async()=>({}),
  partyMapForRoster:()=>new Map(),sourceLineHTML:()=>'',declaredLedgerHTML:()=>'',DECLARED_BUCKET_LABELS:{},
  esc:String,subjectHash:()=>'',entityHrefAttr:()=>'',goRoute:path=>routes.push(path),
 });
 await render(new URLSearchParams('pid=101&person=Wrong&page=2'),false);
 assert.match($('declared-summary').innerHTML,/Alex Example/);
 assert.match($('declared-pagination').innerHTML,/Page 2 of 3/);
 $('declared-query').onsearch();
 assert.deepEqual(routes,[]);
 await render(new URLSearchParams('pid=101&q=event&page=2'),false);
 $('declared-query').value='';
 $('declared-query').onsearch();
 assert.deepEqual(routes,['/declared?person=Alex+Example&pid=101']);
 await render(new URLSearchParams('pid=other&person=Alex+Example'),false);
 assert.doesNotMatch($('declared-summary').innerHTML,/Alex Example/);
 assert.match($('declared-list').innerHTML,/no recent changes/);
});
