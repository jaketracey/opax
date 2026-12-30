import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {readFileSync} from 'node:fs';
import {contractsFixture} from './contracts-table-fixture.mjs';
import {mountDataTable, toCSV} from '../public/datatable.js';
import {contractTitle, contractRows, placeholderContract, ausTenderURL, contractsTableConfig, contractsHubHTML, supplierContractsHTML, publicContractQuery, supplierNoticeHTML} from '../public/contracts-table.js';
import {offline, loadWorker} from './worker-harness.mjs';

const pub = new URL('../public/', import.meta.url).pathname;
const index = JSON.parse(readFileSync(pub + 'suppliers.json'));
const publicSupplier=index.suppliers.find(s=>s.count>=50 && s.count<=2000);

test('readable procurement titles retain descriptions and avoid agency references', () => {
  assert.equal(contractTitle({title:'460001', description:'Building maintenance', agency:'Example agency'}),'Building maintenance');
  assert.equal(contractTitle({title:'460001', agency:'Example agency'}),'Contract with Example agency');
  assert.equal(contractTitle({title:'Building maintenance'}),'Building maintenance');
  assert.equal(placeholderContract({start_date:'1900-01-01',amount:0}),true);
  assert.equal(placeholderContract({start_date:'1900-01-01',amount:10}),false);
  assert.equal(placeholderContract({start_date:'2026-01-01',amount:0}),false);
});

test('the hub uses the table endpoint and suppliers switch modes at the row limit', () => {
  assert.equal(contractsTableConfig({rows:[]}).source.endpoint,'/api/table/contracts');
  const rows = Array.from({length:2000},(_,i)=>({id:`CN${i+1}`}));
  assert.equal(contractsTableConfig({supplierId:'s-fixture',rows,count:2000}).rows,rows);
  const config=contractsTableConfig({supplierId:'s-fixture',rows,count:2001});
  assert.equal(config.rows,undefined);
  assert.deepEqual(config.source,{endpoint:'/api/table/contracts',params:{supplier:'s-fixture'}});
  assert.equal(config.columnsVisible.includes('id'),false);
  assert.equal(config.primaryLink({id:'CN1',url:'javascript:alert(1)'}),ausTenderURL({id:'CN1'}));
  assert.equal(ausTenderURL({id:'CN1',url:'https://foreign.invalid/'}),ausTenderURL({id:'CN1'}));
  assert.equal(ausTenderURL({id:'invalid'}),null);
});

test('identical descriptions have distinct, visible AusTender search links on the hub and supplier page', async () => {
  const rows = ['CN123456', 'CN123457-A2'].map(id => ({
    id, title:'Consultancy services', agency:'Example agency', amount:7500, start_date:'2026-01-01',
    link_scope:'source_register', url:'https://www.tenders.gov.au/',
  }));
  const params = new URLSearchParams();
  for (const html of [
    await contractsHubHTML(async () => ({rows, total:rows.length, page:1, pageSize:50}), params),
    supplierContractsHTML(rows, 's-fixture', params),
  ]) {
    const doc = new JSDOM(html).window.document;
    const links = [...doc.querySelectorAll('tbody td[data-phone-title] a[href*="tenders.gov.au"]')];
    assert.equal(links.length, 2);
    for (const {id} of rows) {
      const link = links.find(a => a.textContent.includes(id));
      assert.ok(link, 'notice number is part of the visible link name');
      assert.match(link.textContent, /Consultancy services/);
      assert.match(link.textContent, /Search AusTender/);
      assert.equal(link.href, 'https://www.tenders.gov.au/Search/KeywordSearch?keyword=' + id);
    }
    assert.equal(doc.querySelectorAll('tbody .dt-actions').length, 0, 'one action has one tab stop');
  }
});

test('direct notice links retain their destination and invalid IDs cannot create source links', async () => {
  const url='https://www.tenders.gov.au/Cn/Show/example';
  const rows = [{id:'CN471', title:'Hosting', url}, {id:'bad<img>', title:'Hosting', url}];
  const html=await contractsHubHTML(async () => ({rows,total:2,page:1,pageSize:50}), new URLSearchParams());
  const doc=new JSDOM(html).window.document;
  const links=doc.querySelectorAll('tbody td[data-phone-title] a');
  assert.equal(links.length, 1);
  assert.equal(links[0].href, url);
  assert.match(links[0].textContent, /AusTender.*CN471/);
  assert.doesNotMatch(links[0].textContent, /Search/);
  assert.equal(doc.querySelector('tbody img'),null);
});

test('the fixture searches CN ids, combines facets with ranges, pages, and exports the full filtered view', async () => {
  const fixture=contractsFixture(pub);
  const supplier=publicSupplier;
  const base=new URL('https://fixture.invalid/api/table/contracts');base.searchParams.set('supplier',supplier.id);
  const first=await (await fixture(base)).json();
  assert.ok(first.total>first.rows.length);
  base.searchParams.set('q',first.rows[0].id);
  const found=await (await fixture(base)).json();assert.ok(found.rows.some(r=>r.id===first.rows[0].id));
  base.searchParams.delete('q');base.searchParams.set('f.agency',JSON.stringify([first.rows[0].agency]));
  base.searchParams.set('f.amount',JSON.stringify({min:first.rows[0].amount}));
  const filtered=await (await fixture(base)).json();
  assert.ok(filtered.total>0);assert.ok(filtered.rows.every(r=>r.agency===first.rows[0].agency && r.amount>=first.rows[0].amount));
  base.searchParams.set('format','csv');
  const csv=await (await fixture(base)).text();assert.ok(csv.includes(first.rows[0].id));assert.ok(csv.includes(String(first.rows[0].amount)));
  base.searchParams.delete('format');base.searchParams.delete('f.agency');base.searchParams.delete('f.amount');base.searchParams.set('page','2');
  const second=await (await fixture(base)).json();assert.equal(second.page,2);assert.notEqual(second.rows[0].id,first.rows[0].id);
});

test('supplier introductions match exact notices only and use the public record for every field', () => {
  const award = {id:'CN12', title:'AB1234', description:'Goods & <services>', agency:'A & B', amount:129.5,
    start_date:'1900-01-01', end_date:'2026-09-17', url:'https://www.tenders.gov.au/Cn/Show/123'};
  const records = [{...award,id:'CN123',amount:700}, award, {id:'CN13',amount:0}];
  const html = supplierNoticeHTML(records, ' cn12 ');
  assert.match(html,/Goods &amp; &lt;services&gt;/);
  assert.match(html,/A &amp; B · End date 17 Sep 2026/);
  assert.match(html,/\$129\.50/);
  assert.match(html,/Show\/123".*Read notice CN12 on AusTender/);
  assert.doesNotMatch(html,/1900|CN123|AB1234/);
  assert.match(supplierNoticeHTML([{...award,url:'https://example.org/'}], 'CN12'), /KeywordSearch\?keyword=CN12".*Find CN12/);
  for (const q of ['CN1', 'CN13', 'CN14']) {
    const missing = supplierNoticeHTML(records, q);
    assert.match(missing, /No exact match/);
    assert.doesNotMatch(missing, /href=|\$/);
  }
  for (const q of [undefined,'','A & B','CN12<script>']) assert.equal(supplierNoticeHTML(records,q),'');
  assert.equal(publicContractQuery(new URLSearchParams('t.q=CN12&contract=CN123')).q,'CN12');
  assert.equal(publicContractQuery(new URLSearchParams('t.q=&contract=CN123')).q,undefined);
});

test('the supplier introduction follows the table search through edits and Clear all', () => {
  const contracts = [{id:'CN1',amount:10,title:'First notice'}, {id:'CN2',amount:20,title:'Second notice'}];
  const params = new URLSearchParams('t.q=CN1');
  const dom = new JSDOM(supplierContractsHTML(contracts, 's-fixture', params), {url:'https://opax.test/supplier?' + params});
  const root = dom.window.document.querySelector('[data-datatable]');
  const config = contractsTableConfig({supplierId:'s-fixture', rows:contractRows(contracts)});
  let intro;
  const table = mountDataTable(root, config, {onSearch: q => { intro = supplierNoticeHTML(contracts, q); }});
  try {
    assert.match(intro, /First notice/);
    const input = root.querySelector('[data-search]');
    input.value = 'CN2';
    input.dispatchEvent(new dom.window.Event('input', {bubbles:true}));
    input.form.dispatchEvent(new dom.window.Event('submit', {bubbles:true,cancelable:true}));
    assert.match(intro, /Second notice/);
    assert.equal(dom.window.location.search, '?t.q=CN2');
    root.querySelector('[data-clear]').click();
    assert.equal(intro, '');
    assert.equal(dom.window.location.search, '');
  } finally { table.destroy(); dom.window.close(); }
});

test('supplier SSR preserves facts, renders a real first page, and ignores table state in its canonical', async () => {
  const restore=offline();
  try {
    const worker=await loadWorker(new URL('../src/index.ts',import.meta.url).pathname,pub);
    const supplier=publicSupplier;
    const path=`/subject/supplier/${supplier.id}`;
    const response=await worker.fetch(path+'?t.sort=amount:asc&t.page=2');
    assert.equal(response.status,200);assert.equal(response.headers.get('x-robots-tag'),'noindex');
    const html=await response.text();
    assert.ok(html.includes(`href="https://opax.com.au${path}"`));
    assert.match(html,/<table\b/);assert.match(html,/<caption>Contracts<\/caption>/);
    assert.match(html,/Award values are not expenditure/);assert.match(html,/amendments are not added together/);
    assert.doesNotMatch(html,/Loading contracts|Opening the contract/);
    const payload=JSON.parse(html.match(/<script type="application\/json" data-contracts-seed>(.*?)<\/script>/s)[1]);
    assert.equal(payload.supplierId,supplier.id);assert.ok(payload.rows.length<=2000);
    assert.match(html,/Largest listed contract/);
    const largest = Math.max(...payload.rows.map(row => row.amount));
    const award = payload.rows.find(c => c.amount > 0 && c.amount < largest);
    for (const key of ['contract', 't.q']) {
      const linked = await worker.fetch(path + '?' + key + '=' + award.id);
      assert.equal(linked.headers.get('x-robots-tag'),'noindex');
      const doc = new JSDOM(await linked.text()).window.document;
      const first = doc.querySelector('#prerender a[href*="tenders.gov.au"]');
      assert.equal(first?.href, ausTenderURL(award));
      assert.ok(first.textContent.includes(award.id));
      assert.doesNotMatch(doc.querySelector('#prerender').textContent, /Largest listed contract/);
      const record = doc.querySelector('[data-contract-notice]');
      assert.equal(record.querySelector('h2').textContent, award.title);
      assert.ok(record.textContent.includes(award.agency));
      assert.match(record.textContent, /[Aa]ward value.*[Pp]ayments/);
    }
    const guarded=supplierContractsHTML([{id:'CN1',title:'</script><script>bad()</script>',amount:10,start_date:'2026-01-01'}],supplier.id,new URLSearchParams());
    assert.doesNotMatch(guarded,/<script>bad\(\)/);
  } finally {restore();}
});

test('legacy contract queries filter the shared table before hydration', () => {
  const params = new URLSearchParams({contract: 'CN1'});
  assert.equal(publicContractQuery(params).q, 'CN1');
  const html = supplierContractsHTML([
    {id: 'CN1', title: 'Maintenance', agency: 'Fixture agency', amount: 10, start_date: '2026-01-01'},
    {id: 'CN2', title: 'Training', agency: 'Fixture agency', amount: 20, start_date: '2026-01-01'},
  ], 's-fixture', params);
  const seed = JSON.parse(html.match(/data-contracts-seed>(.*?)<\/script>/s)[1]);
  assert.equal(seed.page.total, 1);
  assert.deepEqual(seed.page.rows.map(row => row.id), ['CN1']);
});

test('a supplier link keeps the exact public notice and both dates through to the profile and CSV', async () => {
  const supplier_id = 's-0123456789abcdef0123';
  const row = {supplier_id, supplier:'Example supplier', agency:'Agency', title:'Support',
    id:'CN123-A1', start_date:'2026-09-28', end_date:'2027-09-27', amount:1000};
  const html = await contractsHubHTML(async () => ({rows:[row],total:1,page:1,pageSize:50}), new URLSearchParams({'t.q':'private search'}));
  const hub = new JSDOM(html).window.document;
  const links = [...hub.querySelectorAll('tbody a[href^="/subject/supplier/"]')];
  assert.equal(links.length,2); // desktop cell and phone metadata
  for (const link of links) assert.equal(link.getAttribute('href'), '/subject/supplier/' + supplier_id + '?t.q=CN123-A1');
  const href = contractsTableConfig().columns.find(c => c.key === 'supplier').href;
  assert.equal(href({...row,id:'CN12&x=other'}), '/subject/supplier/' + supplier_id);
  assert.equal(href({...row,supplier_id:'unknown'}), null);

  const rows = contractRows([row, {...row,id:'CN456',end_date:'1900-01-01'}, {...row,id:'CN789',end_date:''}]);
  assert.deepEqual(rows.map(r => r.end_date), ['2027-09-27',null,null]);
  const detail = new JSDOM(supplierContractsHTML(rows, supplier_id, new URL(links[0].href,'https://opax.test').searchParams)).window.document;
  for (const page of [hub, detail]) {
    assert.equal(page.querySelectorAll('tbody tr').length,1);
    assert.match(page.querySelector('tbody .dt-phone-meta').textContent,/28 Sep 2026.*27 Sep 2027/);
    assert.match(page.querySelector('thead').textContent,/End date/);
  }
  const csv = toCSV(rows, contractsTableConfig({supplierId:supplier_id,rows}));
  assert.match(csv,/Start date,End date/);
  assert.match(csv,/2026-09-28,2027-09-27/);
  assert.doesNotMatch(csv,/1900-01-01/);
});
