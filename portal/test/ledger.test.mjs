import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {buildFlows, filterFlows, windowFlow, aggregateDonors, sortRows, buildCSV, parseLedgerParams, serializeLedgerParams, ledgerPage, mountLedger} from '../public/ledger.js';
const row={donorId:'donor:test',donor:'Test',industry:'gambling',party:'Labor',partyColour:'#f00',total:105,count:4,firstYear:2020,lastYear:2022,byYear:{2020:[60,1],2022:[40,2]},undated:[5,1]};
test('selected years recalculate amounts, counts and dates without mutating lifetime data',()=>{
 assert.equal(windowFlow(row,null,null),row);
 assert.deepEqual(windowFlow(row,2020,2020),{...row,total:60,count:1,firstYear:2020,lastYear:2020});
 assert.equal(windowFlow(row,2021,2021),null);
 assert.equal(windowFlow(row,2022,2020),null);
 assert.equal(windowFlow(row,null,2020).total,60);
 assert.equal(windowFlow(row,2022,null).total,40);
 assert.equal(windowFlow(row,2020,2022).total,100);
 assert.equal(windowFlow(row,2020,2022).count,3);
 assert.equal(row.total,105);
});
test('year filters omit unknown dates and invalid cells rather than reusing lifetime totals',()=>{
 for (const byYear of [undefined,{}, {2020:[Infinity,1]}, {2020:[10,'1']}, {2020:[10]}, {oops:[10,1]}]) {
  const unknown={...row,byYear};assert.equal(windowFlow(unknown,2020,2020),null);assert.equal(windowFlow(unknown,null,null).total,105);
 }
 assert.equal(windowFlow({...row,byYear:{2020:[0,2]}},2020,2020).count,2);
});
test('filters intersect selected yearly values before donor aggregation, ranking, minimums and export',()=>{
 const other={...row,party:'Liberal',total:205,byYear:{2020:[20,1],2022:[180,2]}};
 const filtered=filterFlows([row,other],{q:'test',industry:'gambling',yearFrom:2020,yearTo:2020});
 assert.deepEqual(filtered.map(r=>r.total),[60,20]);
 assert.equal(filtered.filter(r=>r.total>=70).length,0);
 const donors=aggregateDonors(filtered).filter(r=>r.total>=70);assert.equal(donors.length,1);
 assert.equal(donors[0].total,80);assert.equal(donors[0].count,2);assert.equal(donors[0].topParty,'Labor');assert.equal(donors[0].topShare,0.75);
 assert.equal(filterFlows([row,other],{party:'Liberal',yearFrom:2020}).length,1);
 assert.equal(filterFlows([row],{industry:'mining',yearFrom:2020}).length,0);
 assert.equal(sortRows(filtered,'total','desc')[0].party,'Labor');
 assert.match(buildCSV('flows',filtered,[]),/Test,Gambling,Labor,60,1,2020,2020/);
 assert.match(buildCSV('donors',donors,[]),/Test,Gambling,80,2,2,2020,2020,Labor,75/);
});
test('published Queensland Tabcorp FY2020-21 ranks Labor first and agrees with Ask calculation data',()=>{
 const data=JSON.parse(readFileSync(new URL('../public/graph/money.qld.json',import.meta.url)));
 const rows=sortRows(filterFlows(buildFlows(data),{q:'Tabcorp',yearFrom:2020,yearTo:2020}),'total','desc');
 assert.deepEqual(rows.map(({party,total,count,firstYear,lastYear})=>({party,total,count,firstYear,lastYear})),[
  {party:'Labor',total:12100,count:2,firstYear:2020,lastYear:2020},
  {party:'LNP',total:11990,count:2,firstYear:2020,lastYear:2020},
 ]);
 assert.equal(aggregateDonors(rows)[0].total,24090);
 assert.equal(filterFlows(buildFlows(data),{q:'Tabcorp'}).reduce((s,r)=>s+r.total,0),184885);
});
test('shareable receipts params resolve exact IDs and retain dated donor scope',()=>{
 const data=JSON.parse(readFileSync(new URL('../public/graph/money.qld.json',import.meta.url)));
 const parsed=parseLedgerParams(new URLSearchParams('jur=qld&type=receipts&focus=donor:tabcorp&party=party:Labor&industry=gambling&from=2020&to=2020&min=0'),data);
 assert.equal(parsed.ok,true); assert.deepEqual(parsed.filters,{q:'',industry:'gambling',industryId:'gambling',party:'Labor',partyId:'party:Labor',focusDonorId:'donor:tabcorp',focusDonor:'Tabcorp Holdings Limited',yearFrom:2020,yearTo:2020,min:0});
 const rows=filterFlows(buildFlows(data),parsed.filters); assert.deepEqual(rows.map(r=>[r.donor,r.party,r.total]),[['Tabcorp Holdings Limited','Labor',12100]]);
 assert.match(buildCSV('flows',rows,['donor = Tabcorp']),/donor = Tabcorp/);
});
test('donation links retain the federal measure, year and party through sharing and export',()=>{
 const data=JSON.parse(readFileSync(new URL('../public/graph/money-receipts.json',import.meta.url)));
 const parsed=parseLedgerParams('jur=federal&type=receipts&receipt=donations&party=party:Labor&from=2023&to=2023',data);
 assert.equal(parsed.ok,true);
 assert.equal(parsed.donationsOnly,true);
 const state={...parsed,...parsed.filters,jur:parsed.jurisdiction,sort:{flows:parsed.sort}};
 const params=serializeLedgerParams(state,data);
 assert.equal(params.get('receipt'),'donations');
 assert.deepEqual(parseLedgerParams(params,data),parsed);
 assert.equal(serializeLedgerParams({...state,donationsOnly:false},data).has('receipt'),false);
 const rows=filterFlows(buildFlows(data,state),state);
 const published=data.nodes.find(n=>n.id==='party:Labor').by_type_year['2023-24'];
 assert.deepEqual(rows.reduce(([sum,count],r)=>[sum+r.total,count+r.count],[0,0]),published.donation_received);
 assert.ok(rows.length>25);
 assert.equal(aggregateDonors(rows).reduce((sum,r)=>sum+r.total,0),published.donation_received[0]);
 assert.ok(filterFlows(buildFlows(data),state).reduce((sum,r)=>sum+r.total,0)>published.donation_received[0]);
});
test('only donations from recipient returns count, excluding returned gifts and keeping undated amounts apart',()=>{
 const edge={source:'donor:x',target:'party:X',total:800,count:6,
   by_type:{donation_received:300,other_receipt:400,public_funding:100},
   by_type_year:{'2021-22':{donation_received:[50,1]},'2022-23':{donation_received:[220,2],other_receipt:[400,1]},'unknown':{donation_received:[30,1]},'2023-24':{public_funding:[100,1]}},
   donation_exclusions:{by_type:{donation_received:50},by_type_year:{'2021-22':{donation_received:[50,1]}}}};
 const data={nodes:[{id:'donor:x',kind:'donor',label:'X'},{id:'party:X',kind:'party',label:'Party X'}],edges:[edge]};
 const flows=buildFlows(data,{donationsOnly:true});
 assert.equal(flows.length,1);
 const [gift]=flows;
 assert.deepEqual([gift.total,gift.count,gift.firstYear,gift.lastYear],[250,3,2022,2022]);
 assert.deepEqual(gift.undated,[30,1]);
 assert.equal(windowFlow(gift,2021,2021),null);
 assert.equal(windowFlow(gift,2022,2022).total,220);
 assert.equal(windowFlow(gift,2023,2023),null);
 assert.match(buildCSV('flows',flows,[]),/Party X,250,3,2022,2022/);
 assert.equal(buildFlows(data)[0].total,700);
});
test('unknown or unsupported receipts params fail closed rather than widening',()=>{
 for(const query of ['jur=vic&receipt=donations','receipt=other','receipt=donations&receipt=donations','receipt=']) assert.equal(parseLedgerParams(query).ok,false,query);
 const data=JSON.parse(readFileSync(new URL('../public/graph/money.qld.json',import.meta.url)));
 for(const query of ['jur=qld&type=grants','jur=qld&focus=donor:nope','jur=qld&party=party:nope','jur=qld&industry=nope','jur=qld&from=2027','jur=qld&from=2022&to=2020','jur=qld&view=compact','jur=constructor','jur=qld&party=party:Labor&party=party:LNP','jur=qld&from=2020&from=2021']) {
  const parsed=parseLedgerParams(new URLSearchParams(query),data); assert.equal(parsed.ok,false,query); assert.match(parsed.error,/unsupported|unknown|between|earlier|minimum|more than one/i,query);
 }
});
test('every published jurisdiction matches independently summed year cells, including gaps and one-sided ranges',()=>{
 for(const file of ['money.json','money.qld.json','money.vic.json','money.tas.json']) {
  const data=JSON.parse(readFileSync(new URL('../public/graph/'+file,import.meta.url)));
  const nodes=new Map(data.nodes.map(n=>[n.id,n]));
  const receipts=data.edges.filter(e=>nodes.get(e.source)?.kind==='donor'&&nodes.get(e.target)?.kind==='party'&&!e.grant&&!e.flow);
  for(const [from,to] of [[1998,2026],[2020,2020],[2020,2022],[null,2010],[2025,null]]) {
   // A typed edge counts its typed cells (each receipt once, from the party's own return), keyed by the
   // financial year's first year; an edge without typed cells (the state files) counts its record cells.
   // Public Funding is never a donor's money (A35), so the ledger leaves it out.
   const cells=e=>e.by_type?Object.entries(e.by_type_year||{}).flatMap(([period,types])=>Object.entries(types).filter(([type])=>type!=='public_funding').map(([,cell])=>[String(period).slice(0,4),cell])):Object.entries(e.byYear||{});
   const expected=receipts.flatMap(cells).filter(([y])=>(from==null||+y>=from)&&(to==null||+y<=to));
   const rows=filterFlows(buildFlows(data),{yearFrom:from,yearTo:to});
   assert.equal(rows.reduce((s,r)=>s+r.total,0),expected.reduce((s,[,v])=>s+v[0],0),`${file}: amount ${from}-${to}`);
   assert.equal(rows.reduce((s,r)=>s+r.count,0),expected.reduce((s,[,v])=>s+v[1],0),`${file}: count ${from}-${to}`);
  }
 }
});

test('shareable selection round trips exact filters, donor aggregation and sort order',()=>{
 const data=JSON.parse(readFileSync(new URL('../public/graph/money.qld.json',import.meta.url)));
 const state={jur:'qld',view:'donors',q:'Tabcorp',industry:'gambling',party:'Labor',focusDonorId:'donor:tabcorp',yearFrom:2020,yearTo:2020,min:0,sort:{donors:{key:'donor',dir:'asc'}}};
 const params=serializeLedgerParams(state,data), parsed=parseLedgerParams(params,data);
 assert.equal(parsed.ok,true);assert.equal(parsed.jurisdiction,'qld');assert.equal(parsed.view,'donors');assert.deepEqual(parsed.sort,state.sort.donors);
 assert.equal(parsed.filters.partyId,'party:Labor');assert.equal(parsed.filters.focusDonorId,'donor:tabcorp');assert.equal(parsed.filters.q,'Tabcorp');
 const rows=aggregateDonors(filterFlows(buildFlows(data),parsed.filters));assert.equal(rows.length,1);assert.equal(rows[0].total,12100);
 const cleared=serializeLedgerParams({...state,q:'',industry:'',party:'',focusDonorId:'',yearFrom:null,yearTo:null},data);
 for(const key of ['q','industry','party','focus','from','to','min'])assert.equal(cleared.has(key),false);
 assert.equal(parseLedgerParams(cleared,data).view,'donors');
 assert.equal(serializeLedgerParams({...state,party:'Unresolved party'},data),null);
});
test('presentation params fail closed for invalid, cross-view and duplicate sorting',()=>{
 for(const query of ['view=constructor','view=donors&sort=party','view=flows&sort=topParty','sort=__proto__','dir=sideways','view=donors&view=flows','sort=total&sort=donor'])assert.equal(parseLedgerParams(query).ok,false,query);
 for(const query of ['view=donors&sort=topParty&dir=asc','view=flows&sort=years&dir=desc','view=flows'])assert.equal(parseLedgerParams(query).ok,true,query);
});

test('page links are positive whole numbers and round trip with sorting',()=>{
 const data = {nodes:[]};
 const state = {jur:'federal',view:'flows',sort:{flows:{key:'donor',dir:'asc'}},page:2};
 const params = serializeLedgerParams(state,data);
 const parsed = parseLedgerParams(params,data);
 assert.equal(parsed.page,2);
 assert.deepEqual(parsed.sort,state.sort.flows);
 assert.equal(serializeLedgerParams({...state,page:1},data).has('page'),false);
 for (const query of ['page=0','page=1.5','page=-2','page=','page=3&page=1','page=1e4','page=9007199254740992'])
  assert.equal(parseLedgerParams(query,data).ok,false,query);
});

test('both receipt views page the sorted selection without shrinking exports',()=>{
 const data=JSON.parse(readFileSync(new URL('../public/graph/money.qld.json',import.meta.url)));
 const flows=buildFlows(data);
 for(const [view,items] of [['flows',flows],['donors',aggregateDonors(flows)]]) {
  const rows=sortRows(items,'total','desc');
  const first=ledgerPage(rows,1),last=ledgerPage(rows,Number.MAX_SAFE_INTEGER);
  assert.equal(first.items.length,25);
  assert.equal(last.page,Math.ceil(rows.length/25));
  assert.equal(last.items.at(-1),rows.at(-1));
  assert.deepEqual(Array.from({length:last.pages},(_,i)=>ledgerPage(rows,i+1).items).flat(),rows);
  assert.ok(buildCSV(view,rows,[]).length>buildCSV(view,first.items,[]).length);
 }
 assert.deepEqual(ledgerPage([],8),{page:1,pages:1,start:0,items:[]});
});

function overlappingReturns() {
 const figures=(year,total)=>({total,count:1,firstYear:year,lastYear:year,byYear:{[year]:[total,1]}})
 const source='donor:sample',target='party:Example'
 return {
  meta:{jurisdiction:'tas',generated:'2026-10-18'},
  nodes:[
   {id:target,kind:'party',label:'Example'},
   {id:source,kind:'donor',label:'Sample',...figures(2025,1800),returnReferences:[{transaction_id:'first',year:'2025-26'}]},
   {id:source,kind:'donor',label:'SAMPLE',...figures(2026,1100),returnReferences:[{transaction_id:'second',year:'2026-27'}]},
  ],
  edges:[{source,target,...figures(2026,1100)},{source,target,...figures(2025,1800)}],
 }
}

test('separate TEC return references survive a legacy node ID collision, year filtering and CSV export',()=>{
 const data=overlappingReturns(), original=structuredClone(data)
 const rows=buildFlows(data)
 assert.deepEqual(rows.map(r=>r.return_reference),['2026-27 · second','2025-26 · first'])
 assert.deepEqual(rows.map(r=>r.donorId),['donor:sample','donor:sample'])
 assert.deepEqual(rows.map(r=>r.donorHref),['/subject/donor/SAMPLE','/subject/donor/Sample'])
 const sources=aggregateDonors(rows)
 assert.deepEqual(sources.map(r=>r.total),[1100,1800])
 const selected=filterFlows(rows,{focusDonorId:'donor:sample',yearFrom:2025,yearTo:2025})
 assert.deepEqual(aggregateDonors(selected).map(r=>r.return_reference),['2025-26 · first'])
 for(const [view,items] of [['flows',rows],['donors',sources]]){
   const csv=buildCSV(view,items,[])
   assert.match(csv,/1800,.*2025-26 · first/)
   assert.match(csv,/1100,.*2026-27 · second/)
 }
 assert.deepEqual(data,original)
})

test('the retained TEC exception requires unique references and a one-to-one year and amount match',()=>{
 for(const change of [
  d=>{d.meta.generated='2027-01-01'},
  d=>{d.meta.jurisdiction='qld'},
  d=>{d.nodes[1].returnReferences[0].transaction_id='second'},
  d=>{d.nodes[1].returnReferences[0].year='2020-21'},
  d=>{d.edges[0].byYear[2026][0]++},
  d=>{d.edges[1]={...d.edges[0]}},
  d=>{d.edges.push({...d.edges[0]})},
  d=>{d.nodes[2].count=2},
 ]){
  const data=overlappingReturns()
  change(data)
  assert.equal(aggregateDonors(buildFlows(data)).length,1)
 }
})

async function withLedger(data, params, check) {
 const dom=new JSDOM('<main></main>');
 const saved={document:globalThis.document, fetch:globalThis.fetch, create:URL.createObjectURL};
 let ledger, download;
 try {
  const document=globalThis.document=dom.window.document;
  globalThis.fetch=async()=>Response.json(data);
  URL.createObjectURL=blob=>{download=blob;return 'blob:ledger-test'};
  dom.window.HTMLAnchorElement.prototype.click=()=>{};
  const get=selector=>document.querySelector(selector);
  const links=[];
  ledger=mountLedger(get('main'),{params,onParamsChange:params=>{links.push(params);return true}});
  await new Promise(resolve=>setImmediate(resolve));
  const change=(selector,value,event='input')=>{
   get(selector).value=value;
   get(selector).dispatchEvent(new dom.window.Event(event));
  };
  await check({get,change,links,csv:async()=>{get('#lg-export').click();return download.text()}});
 } finally {
  ledger?.destroy();
  globalThis.document=saved.document;globalThis.fetch=saved.fetch;URL.createObjectURL=saved.create;
  dom.window.close();
 }
}

test('a missing financial year is distinct from zero and recovery preserves party and donation filters',async()=>{
 // Legacy record years, public funding and the overall release description
 // extend past the last dated receipt in this fixture.
 const source='donor:sample',target='party:Labor';
 const data={
  meta:{jurisdiction:'federal',coverage:'financial years 2023-24 to 2025-26',uncapped:true},
  nodes:[{id:source,kind:'donor',label:'Sample'},{id:target,kind:'party',label:'Labor'}],
  edges:[{source,target,total:99999,byYear:{2025:[99999,1]},
   by_type:{donation_received:1200,other_receipt:400,public_funding:900},
   by_type_year:{'2023-24':{other_receipt:[100,1]},'2024-25':{donation_received:[1200,1],other_receipt:[300,1]},'2025-26':{public_funding:[900,1]}}}],
 };
 await withLedger(data,'receipt=donations&party=party:Labor&from=2025&to=2025',async({get,change,links,csv})=>{
  const summary=()=>get('.lg-summary').textContent;
  assert.doesNotMatch(summary(),/\$0/);
  assert.match(summary(),/2025–26/);
  assert.match(summary(),/2023–24 to 2024–25/);
  assert.match(get('.lg-fineprint').textContent,/2023–24 to 2024–25/);
  assert.equal(get('#lg-year-to').placeholder,'2024');
  assert.ok(get('#lg-export').disabled);
  assert.ok(!get('#lg-copy').disabled);
  assert.ok(get('.lg-table').hidden&&get('.lg-cards').hidden);
  get('#lg-use-year').click();
  for(const key of ['from','to'])assert.equal(links.at(-1).get(key),'2024');
  assert.equal(links.at(-1).get('receipt'),'donations');
  assert.equal(links.at(-1).get('party'),'party:Labor');
  assert.match(summary(),/\$1,200/);
  change('#lg-year-to','2026');
  assert.match(summary(),/\$1,200/);
  assert.match(summary(),/2024–25 only/);
  assert.match(summary(),/2025–26 to 2026–27/);
  const file=await csv();
  assert.match(file,/2023–24 to 2024–25/);
  assert.match(file,/2024–25 only/);
  assert.match(file,/2025–26 to 2026–27/);
  assert.match(file,/Donations only/);
  assert.doesNotMatch(file,/1998–2026/);
  change('#lg-receipt','all','change');
  assert.match(summary(),/\$1,500/);
  change('#lg-year-to','2024');
  change('#lg-q','no matching source 12345');
  assert.match(summary(),/0 flows/);
  assert.ok(!get('#lg-export').disabled);
 });
});

test('state ledger coverage uses dated receipt rows, excluding grants, undated records and gaps',async()=>{
 const data=overlappingReturns();
 data.meta.coverage='financial years 2010-11 to 2026-27';
 data.nodes.push({kind:'grantor',id:'grantor:state'});
 data.edges.push({source:'grantor:state',target:'donor:sample',flow:'grants',byYear:{2024:[500,1]},total:500});
 data.edges.push({source:'donor:sample',target:'party:Example',undated:[123,1],total:123,count:1});
 data.edges.push({source:'donor:sample',target:'party:Example',byYear:{2023:[200,1]},total:200,count:1,firstYear:2023,lastYear:2023});
 await withLedger(data,'jur=tas&to=2022',async({get,change,csv})=>{
  const summary=()=>get('.lg-summary').textContent;
  assert.ok(get('#lg-export').disabled);
  assert.match(get('#lg-use-year').textContent,/2023–24/);
  change('#lg-year-to','2024');
  assert.match(summary(),/\$200/);
  assert.match(summary(),/2024–25/);
  change('#lg-year-from','2024');
  assert.ok(get('#lg-export').disabled);
  assert.doesNotMatch(summary(),/\$0/);
  change('#lg-year-to','');
  assert.match(summary(),/\$2,900/);
  assert.match(summary(),/2025–26 to 2026–27/);
  assert.match(await csv(),/rounded/i);
  change('#lg-year-from','');
  assert.match(summary(),/\$3,223/);
  assert.match(summary(),/undated/);
 });
});
