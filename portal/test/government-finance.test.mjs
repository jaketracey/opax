import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {governmentFinancePage,governmentFinanceRows,clearedGovernmentFinance} from '../src/government-finance.ts';
import {governmentFinanceTableConfig,hydrateRegisterTables} from '../public/register-tables.js';
import {toCSV} from '../public/datatable.js';

const CC='https://creativecommons.org/licenses/by/4.0/';
const source='https://www.abs.gov.au/statistics/economy/government/government-finance-statistics-annual/2024-25/55120DO003_202425.xlsx';
const dimensions={level_of_government:'State',jurisdiction:'New South Wales',sector:'General government',consolidation:'Table 231. General government - state - New South Wales'};
const receipt={status:200,challenge:false,snapshot:'2026-10-17T00:00:00Z',sha256:'a'.repeat(64)};
const document={id:'55120DO003_202425',url:source,title:dimensions.consolidation,release:'2024-25',release_date:'2026-04-21',status:'cleared',dimensions,receipt,exceptions:[],licence:{status:'open',url:CC,workbook_reviewed:true}};
const fixture=()=>({schema:1,generated_at:receipt.snapshot,release:'2024-25',release_date:'2026-04-21',release_url:source.slice(0,source.lastIndexOf('/')),
 licence:{name:'CC BY 4.0',url:CC,terms_url:'https://www.abs.gov.au/website-privacy-copyright-and-disclaimer',attribution:'Australian Bureau of Statistics (2024–25), Government Finance Statistics, Annual, accessed 17 October 2026.',changes:'Selected published cells reformatted.'},documents:[structuredClone(document)],
 rows:['2023-24','2024-25'].flatMap(reference_year=>Object.entries({revenue:120000,expenses:100000,net_operating_balance:20000,net_lending_borrowing:15000,net_worth:200000}).map(([measure,value],i)=>({...dimensions,...receipt,release:'2024-25',release_date:'2026-04-21',reference_year,measure,measure_as_published:measure,value,source_marker:null,unit:'AUD million',prices_basis:'Current prices',series_basis:'Original',published:true,workbook:document.id+'.xlsx',sheet:'Table_1',cell:'B'+(i+7),source_url:source,licence:'CC BY 4.0',licence_url:CC})))});
const block=(title,text)=>`<h1>${title}</h1><p>${text}</p>`;
const page=(h,path='')=>governmentFinancePage(new URL('https://opax.test/register/government-finance'+path),async()=>h,block);

test('SSR shows jurisdiction figures, fiscal years, accrual/consolidation explanation and receipts',async()=>{
 const result=await page(fixture());assert.equal(result.status,200);
 const doc=new JSDOM(result.prerender).window.document;
 assert.equal(doc.querySelector('h1').textContent,'Government finance');
 const lead=doc.querySelector('.gfs-overview[data-gfs-group]');
 assert.equal(lead.dataset.gfsGroup,'New South Wales');assert.match(lead.querySelector('.gfs-group-name').textContent,/New South Wales/);
 // One published group: no comparison table to build.
 assert.equal(doc.querySelector('#gfs-compare'),null);
 assert.match(doc.body.textContent,/\$120bn/);assert.doesNotMatch(lead.querySelector('.gfs-figures').textContent,/Not published|Net debt/);
 assert.match(lead.querySelector('.gfs-summary').textContent,/revenue of \$120bn and expenses of \$100bn\. That is an operating surplus of \$20bn\./);
 assert.match(doc.body.textContent,/accrual accounting/);assert.match(doc.body.textContent,/consolidates transfers/);
 const sections=[...doc.querySelectorAll('section[aria-labelledby^="gfs-"]')];
 assert.ok(sections.length>=5);
 // Every section that shows a source figure carries its receipt.
 for(const section of sections.filter(s=>s.querySelector('a[title]')))assert.match(section.textContent,/Snapshot.*CC BY 4\.0/s);
 assert.match(result.prerender,/Table_1!B7/);assert.match(result.prerender,/2026-04-21/);
 assert.equal(doc.querySelectorAll('a[href^="/state"]').length,0);
});

test('page and export contain only ABS published groups, never cross-level sums',async()=>{
 const h=fixture();const base=h.rows[0];
 h.rows.push({...base,published:false,value:999999999,jurisdiction:'Calculated total'});
 h.rows.push({...base,published:true,value:888888888,level_of_government:'All levels of government',jurisdiction:'Australia'});
 const rows=governmentFinanceRows(h),config=governmentFinanceTableConfig(rows),csv=toCSV(rows,config);
 assert.equal(rows.length,10);assert.doesNotMatch(csv,/999999999|888888888|Calculated total/);
 assert.deepEqual(rows.map(r=>r.value_million),fixture().rows.map(r=>r.value));
 const result=await page(h);assert.doesNotMatch(result.prerender,/999999999|888888888|Calculated total/);
 assert.ok(csv.includes('SHA-256'));assert.ok(csv.includes(receipt.sha256));assert.ok(csv.includes('Published value (AUD million)'));
});

test('held or unreviewed files and broken provenance never enter page, hydration or CSV',async()=>{
 for(const mutate of [h=>h.documents[0].status='held',h=>h.documents[0].licence.status='held',h=>h.documents[0].licence.workbook_reviewed=false,h=>h.documents[0].exceptions.push('Notice to review'),h=>h.rows.forEach(r=>r.sha256='b'.repeat(64))]){
  const h=fixture();mutate(h);const rows=governmentFinanceRows(h);assert.deepEqual(rows,[]);
  assert.equal((await page(h)).status,503);assert.doesNotMatch(toCSV(rows,governmentFinanceTableConfig(rows)),/120000/);
 }
});

test('null remains unavailable, zero remains zero, release vintages stay distinct',async()=>{
 const h=fixture();h.rows[0].value=null;h.rows[1].value=0;
 const older=structuredClone(h.documents[0]);older.release='2023-24';older.id='55120DO003_202324';older.url=older.url.replaceAll('2024-25','2023-24').replace('202425','202324');
 h.documents.push(older);h.rows.push({...h.rows[0],release:older.release,workbook:older.id+'.xlsx',source_url:older.url});
 assert.equal(clearedGovernmentFinance(h).length,11);
 const rows=governmentFinanceRows(h);assert.equal(rows[0].amount,null);assert.equal(rows[1].amount,0);
 assert.ok(rows.some(r=>r.release==='2023-24'));
});

test('SSR and hydrated register table use the same rows without remote calls',async()=>{
 const h=fixture(),result=await page(h),dom=new JSDOM(result.prerender,{url:'https://opax.test/register/government-finance'});
 const original=globalThis.MutationObserver;globalThis.MutationObserver=dom.window.MutationObserver;
 let requests=0;dom.window.fetch=async()=>{requests++;throw Error('Unexpected remote call');};
 try{
  hydrateRegisterTables(dom.window.document);await new Promise(setImmediate);
  assert.equal(requests,0);assert.equal(dom.window.document.querySelectorAll('[data-datatable] tbody tr').length,10);
  assert.match(dom.window.document.body.textContent,/\$120bn/);
 }finally{dom.window.document.body.replaceChildren();await new Promise(setImmediate);globalThis.MutationObserver=original;dom.window.close();}
});

test('a year typed into either ABS table selects the reference year, including after hydration',async()=>{
 const hub=JSON.parse(readFileSync(new URL('../public/government-finance/data.json',import.meta.url),'utf8'));
 const path='?jurisdiction=South+Australia&gfs.q=2024-25&gfsFunction.q=Hospital+services+FY+2017–18';
 const result=await page(hub,path);
 const dom=new JSDOM(result.prerender,{url:'https://opax.test/register/government-finance'+path});
 const doc=dom.window.document;
 const state=r=>r.level_of_government==='State' && r.sector==='General government' && r.jurisdiction==='South Australia';
 function check(id,expected){
  const table=doc.querySelector(`[data-register-table="${id}"]`);
  const {total,rows}=JSON.parse(table.querySelector('[data-dt-page]').textContent);
  assert.ok(expected.length>0);
  assert.equal(total,expected.length);
  assert.deepEqual(rows.map(r=>[r.source_locator,r.value_million]),expected.map(r=>[r.workbook+' · '+r.sheet+'!'+r.cell,r.value]));
  assert.ok(table.querySelector('tbody [data-label="Reference year"]'));
 }
 const original=globalThis.MutationObserver;globalThis.MutationObserver=dom.window.MutationObserver;
 try{
  for(const hydrate of [false,true]){
   if(hydrate){hydrateRegisterTables(doc);await new Promise(setImmediate);}
   check('government-finance-table',hub.rows.filter(r=>state(r)&&r.reference_year==='2024-25'));
   check('government-function-table',hub.function_rows.filter(r=>state(r)&&r.reference_year==='2017-18'&&r.group==='Hospital services'));
  }
 }finally{doc.body.replaceChildren();await new Promise(setImmediate);globalThis.MutationObserver=original;dom.window.close();}
});

test('changing government or sector offers just the published areas before submitting',async()=>{
 const hub=JSON.parse(readFileSync(new URL('../public/government-finance/data.json',import.meta.url),'utf8'));
 const path='?level=State&sector=Total+public+sector&jurisdiction=New+South+Wales';
 const dom=new JSDOM((await page(hub,path)).prerender,{url:'https://opax.test/register/government-finance'+path});
 const {document}=dom.window,form=document.querySelector('.gfs-filters');
 const {level,sector,jurisdiction}=form.elements;
 const change=(select,value)=>{
  select.value=value;
  assert.equal(select.value,value);
  select.dispatchEvent(new dom.window.Event('change',{bubbles:true}));
 };
 const values=select=>[...select.options].map(o=>o.value);
 const original=globalThis.MutationObserver;globalThis.MutationObserver=dom.window.MutationObserver;
 try{
  hydrateRegisterTables(document);
  change(level,'National');
  assert.deepEqual(values(sector),['General government']);
  assert.deepEqual(values(jurisdiction),['','Australia']);
  assert.equal(jurisdiction.value,'Australia');
  assert.match(form.querySelector('[role=status]').textContent,/General government.*Australia/);
  // Keep the displayed figures unchanged until the reader submits the form.
  assert.equal(document.querySelector('#gfs-headlines').textContent,'New South Wales');
  change(level,'State');
  assert.ok(values(sector).includes('Total public sector'));
  change(jurisdiction,'New South Wales');
  change(level,'Local');
  assert.equal(jurisdiction.value,'New South Wales');
  assert.ok(!values(sector).includes('Public financial corporations'));
  change(sector,'Total public sector');
  assert.deepEqual(values(jurisdiction),['','Australia']);
  change(sector,'General government');
  change(jurisdiction,'New South Wales');
  const next=await page(hub,'?'+new URLSearchParams(new dom.window.FormData(form)));
  assert.equal(next.status,200);
  const doc=new JSDOM(next.prerender).window.document;
  assert.equal(doc.querySelector('#gfs-headlines').textContent,'New South Wales');
  assert.match(doc.querySelector('.gfs-kicker').textContent,/Local .*General government .*New South Wales/);
  assert.doesNotMatch(doc.querySelector('.gfs-lede').textContent,/combination isn’t available/);
 }finally{document.body.replaceChildren();await new Promise(setImmediate);globalThis.MutationObserver=original;dom.window.close();}
});

test('invalid and repeated selectors fail closed',async()=>{
 for(const query of ['?level=Invented','?level=State&level=Local','?sector=Private','?jurisdiction=Unknown','?gfs.q=a&gfs.q=b'])assert.equal((await page(fixture(),query)).status,400);
});

test('the opening links directly to published tables and explains the ABS level selector',async()=>{
 const hub=JSON.parse(readFileSync(new URL('../public/government-finance/data.json',import.meta.url),'utf8'));
 for(const query of ['', '?level=National']){
  const doc=new JSDOM((await page(hub,query)).prerender).window.document;
  const jump=doc.querySelector('.gfs-lede .money-paths');
  for(const id of ['gfs-compare','gfs-function-series','gfs-series','gfs-terms','gfs-source']){
   assert.equal(!!jump.querySelector(`a[href="#${id}"]`),!!doc.getElementById(id),id);
  }
  const level=doc.querySelector('.gfs-filters [name=level]');
  assert.match(doc.getElementById(level.getAttribute('aria-describedby')).textContent,/Control n\.f\.d\..*not further defined/);
  doc.defaultView.close();
 }
});

test('changing NSW to Commonwealth resets the stale jurisdiction to its first published choice',async()=>{
 const hub=JSON.parse(readFileSync(new URL('../../data/staged/abs-gfs/hub.json',import.meta.url),'utf8'));
 const result=await page(hub,'?level=Commonwealth&sector=General%20government&jurisdiction=New%20South%20Wales');
 assert.equal(result.status,200);
 const doc=new JSDOM(result.prerender).window.document;
 assert.match(doc.querySelector('.gfs-lede .money-context').textContent,/combination isn’t available.*Commonwealth.*Australia/);
 assert.equal(doc.querySelector('[name="level"]').value,'Commonwealth');
 assert.equal(doc.querySelector('[name="jurisdiction"]').value,'Australia');
 assert.deepEqual([...doc.querySelectorAll('[name="jurisdiction"] option')].map(o=>o.value),['','Australia']);
 assert.equal(doc.querySelectorAll('.gfs-overview[data-gfs-group]').length,1);
 assert.equal(doc.querySelector('#gfs-headlines').textContent,'Commonwealth government');
 assert.equal(JSON.parse(doc.querySelector('[data-register-table="government-finance-table"] [data-dt-page]').textContent).total,50);
});

test('National plus Total public sector resets to a valid sector and never renders an empty combination',async()=>{
 const hub=JSON.parse(readFileSync(new URL('../../data/staged/abs-gfs/hub.json',import.meta.url),'utf8'));
 const result=await page(hub,'?level=National&sector=Total%20public%20sector');
 assert.equal(result.status,200);
 const doc=new JSDOM(result.prerender).window.document;
 assert.equal(doc.querySelector('[name="level"]').value,'National');
 assert.equal(doc.querySelector('[name="sector"]').value,'General government');
 assert.deepEqual([...doc.querySelectorAll('[name="sector"] option')].map(o=>o.value),['General government']);
 assert.deepEqual([...doc.querySelectorAll('[name="jurisdiction"] option')].map(o=>o.value),['','Australia']);
 assert.equal(JSON.parse(doc.querySelector('[data-dt-page]').textContent).total,1);
 assert.deepEqual([...doc.querySelectorAll('.gfs-figures dt')].map(n=>n.textContent),['Net debt (L2)']);
 assert.doesNotMatch(doc.querySelector('.gfs-figures').textContent,/Not published/);
});

test('headline cards omit absent measures and retain Not published only for an actual null source cell',async()=>{
 const hub=fixture();hub.rows.find(r=>r.reference_year==='2024-25' && r.measure==='revenue').value=null;
 hub.rows.find(r=>r.reference_year==='2024-25' && r.measure==='expenses').value=0;
 const result=await page(hub),doc=new JSDOM(result.prerender).window.document;
 const values=[...doc.querySelectorAll('.gfs-figures > div')].map(n=>[n.querySelector('dt').textContent,n.querySelector('.gfs-figure-value').textContent]);
 assert.equal(values.length,5);
 assert.equal(values.find(([label])=>label==='Revenue')[1],'Not published');
 assert.equal(values.find(([label])=>label==='Expenses')[1],'$0.00');
 assert.ok(!values.some(([label])=>label==='Net debt (L2)'));
 assert.equal(values.filter(([,value])=>value==='Not published').length,1);
});

test('government finance is reachable under Money',async()=>{
 await import('../public/navigation.js');
 const nav=globalThis.OpaxNavigation;
 assert.equal(nav.active('/register/government-finance'),'money');
 assert.ok(nav.groups.find(g=>g.id==='money').columns.flatMap(c=>c.links).some(link=>link.href==='/register/government-finance'));
});

test('staged projection exposes unique source cells with cleared workbook provenance',()=>{
 const hub=JSON.parse(readFileSync(new URL('../../data/staged/abs-gfs/hub.json',import.meta.url),'utf8'));
 const rows=clearedGovernmentFinance(hub);assert.equal(rows.length,hub.rows.length);assert.ok(rows.length>3000);
 assert.equal(new Set(rows.map(r=>JSON.stringify([r.release,r.level_of_government,r.jurisdiction,r.sector,r.measure,r.reference_year]))).size,rows.length);
 assert.ok(rows.every(r=>r.published && r.source_url.startsWith('https://www.abs.gov.au/')));
});

test('summary names surplus or deficit from the sign of the published balance and adds nothing',async()=>{
 const {governmentFinanceSummary}=await import('../src/government-finance.ts');
 const rows=(values)=>Object.entries(values).map(([measure,value])=>({measure,value,reference_year:'2024-25'}));
 const deficit=governmentFinanceSummary(rows({revenue:398800,expenses:409500,net_operating_balance:-10700,net_lending_borrowing:-48200,net_worth:1200000,net_debt_l2:328100}),'State','Australia','General government');
 assert.equal(deficit,'In 2024–25, total state governments (general government sector) recorded revenue of $398.8bn and expenses of $409.5bn. That is an operating deficit of $10.7bn. Counting net spending on new assets such as roads and buildings, net borrowing was $48.2bn. At 30 June 2025, net worth was $1.2tn and net debt (L2) was $328.1bn.');
 const surplus=governmentFinanceSummary(rows({net_operating_balance:3700,net_lending_borrowing:1400}),'State','Western Australia','General government');
 assert.equal(surplus,'In 2024–25, the Western Australia government (general government sector) recorded an operating surplus of $3.7bn. Counting net spending on new assets such as roads and buildings, net lending was $1.4bn.');
 // The balance is read, never derived from revenue and expenses.
 assert.doesNotMatch(governmentFinanceSummary(rows({revenue:100,expenses:200}),'Commonwealth','Australia','General government'),/deficit|surplus/);
 assert.match(governmentFinanceSummary(rows({net_debt_l2:500}),'National','Australia','General government'),/^For national general government \(general government sector\), at 30 June 2025, net debt \(L2\) was \$500m\.$/);
});

test('trend charts use published years in order, round scale ceilings and count deficit years',async()=>{
 const {governmentFinanceTrend,niceCeiling,balanceStory}=await import('../src/government-finance.ts');
 assert.deepEqual([409492,26337,15000,0.42,0,-5].map(niceCeiling),[450000,30000,15000,0.45,0,0]);
 const rows=[['2016-17',10000],['2015-16',5000],['2019-20',-26337],['2018-19',null],['2017-18',-200]].flatMap(([y,v])=>[
  {measure:'net_operating_balance',reference_year:y,value:v},{measure:'revenue',reference_year:y,value:100}]);
 const points=governmentFinanceTrend(rows);
 assert.deepEqual(points.map(p=>p.year),['2015-16','2016-17','2017-18','2018-19','2019-20']);
 assert.equal(points[0].balance.value,5000);
 const story=balanceStory(points);
 assert.deepEqual([story.years,story.deficits,story.surpluses,story.largestDeficit.year,story.largestSurplus.year],[4,2,2,'2019-20','2016-17']);
 const result=await page(fixture()),doc=new JSDOM(result.prerender).window.document;
 // Two published years are too few for a chart; the figures still show.
 assert.equal(doc.querySelector('.gfs-trend'),null);assert.ok(doc.querySelector('.gfs-figures'));
});

test('lead chart and caption come from the selected group’s own published cells',async()=>{
 const hub=JSON.parse(readFileSync(new URL('../../data/staged/abs-gfs/hub.json',import.meta.url),'utf8'));
 const result=await page(hub,'?level=State&sector=General%20government&jurisdiction=Queensland'),doc=new JSDOM(result.prerender).window.document;
 const own=clearedGovernmentFinance(hub).filter(r=>r.level_of_government==='State' && r.sector==='General government' && r.jurisdiction==='Queensland');
 const years=[...new Set(own.map(r=>r.reference_year))].sort();
 assert.equal(doc.querySelectorAll('.gfs-trend .gfs-axis')[0].children.length,years.length);
 const data=[...doc.querySelectorAll('.gfs-trend-data tbody a[title]')];
 assert.ok(data.length>=years.length);
 for(const link of data)assert.ok(own.some(r=>`${r.workbook} · ${r.sheet}!${r.cell}`===link.title && r.source_url===link.href),link.title);
 const balances=own.filter(r=>r.measure==='net_operating_balance' && r.value!==null);
 assert.match(doc.querySelector('#gfs-trend-balance-text').textContent,new RegExp(`^${balances.filter(r=>r.value<0).length} deficits? and ${balances.filter(r=>r.value>0).length} surplus(es)? in ${balances.length} years\\.`));
 assert.equal(doc.querySelectorAll('.gfs-bar').length,balances.length);
});

test('comparison lists each published group once, ABS total first, with no built totals',async()=>{
 const hub=JSON.parse(readFileSync(new URL('../../data/staged/abs-gfs/hub.json',import.meta.url),'utf8'));
 const doc=new JSDOM((await page(hub)).prerender).window.document;
 const rows=[...doc.querySelectorAll('.gfs-compare tbody tr')].map(r=>r.dataset.gfsGroup);
 assert.equal(rows[0],'Australia');assert.deepEqual(rows.slice(1),[...rows.slice(1)].sort());
 assert.equal(new Set(rows).size,rows.length);
 assert.ok(doc.querySelector('.gfs-compare tr.is-total small').textContent.includes('not a sum'));
 for(const link of doc.querySelectorAll('.gfs-compare a[title]'))assert.ok(clearedGovernmentFinance(hub).some(r=>`${r.workbook} · ${r.sheet}!${r.cell}`===link.title));
});

test('the opening explanation uses only the selected published operating balance',async()=>{
 for(const [balance,expected] of [[20000,'Operating surplus'],[-10700,'Operating deficit'],[0,'Balanced operating result'],[null,null]]){
  const data=fixture();
  data.rows.find(r=>r.reference_year==='2024-25' && r.measure==='net_operating_balance').value=balance;
  const doc=new JSDOM((await page(data)).prerender).window.document;
  const guide=doc.querySelector('.gfs-lede');
  assert.match(guide.querySelector('h2').textContent,/New South Wales, 2024–25/);
  if(expected) {
   assert.ok(guide.querySelector('strong').textContent.includes(expected));
   assert.equal(guide.querySelector('.money-amount').textContent, balance===0?'$0':balance>0?'$20 billion':'$10.7 billion');
  } else {
   assert.equal(guide.querySelector('.money-amount'),null);
   assert.doesNotMatch(guide.textContent,/deficit|surplus/i);
  }
  assert.ok(doc.querySelector('.gfs-filters [name=jurisdiction]'));
  for(const link of doc.querySelectorAll('.money-paths a'))assert.ok(doc.querySelector(link.hash),link.hash);
 }
});

test('yearly figures show the signed ABS value in millions alongside the rounded amount',async()=>{
 const hub=JSON.parse(readFileSync(new URL('../../data/staged/abs-gfs/hub.json',import.meta.url)));
 const result=await page(hub,'?level=Commonwealth&gfs.q=Net+worth+2024-25');
 const doc=new JSDOM(result.prerender).window.document;
 const rows=doc.querySelectorAll('#government-finance-table tbody tr');assert.equal(rows.length,1);
 const source=hub.rows.find(r=>r.level_of_government==='Commonwealth' && r.sector==='General government' && r.reference_year==='2024-25' && r.measure==='net_worth');
 assert.equal(rows[0].querySelector('[data-label="Amount (AUD)"]').textContent,'−$619.3bn');
 assert.equal(rows[0].querySelector('[data-label="Published value (AUD million)"]').textContent,source.value.toLocaleString('en-AU'));
 assert.equal(rows[0].querySelector('[data-label="Original cell"] a').href,source.source_url);
 doc.defaultView.close();
});
