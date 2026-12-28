import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, cp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { shortDate } from '../public/format.js';
import { JSDOM } from 'jsdom';
import { projectReports, projectReportIndexes, buildReportCatalog } from '../../scripts/build_report_catalog.mjs';
import { renderReport } from '../src/report-records.ts';
import { officialReportsPage } from '../src/official-reports.ts';
import { REPORT_COLLECTIONS, queryReports, reportOptions, reportState, reportRoot, reportResultsHTML, reportCount, reportFilterCount, PAGE_SIZE } from '../public/official-reports-model.js';
const publicRoot = new URL('../public/', import.meta.url);
const read = async path => JSON.parse(await readFile(new URL(path.replace(/^\//, ''), publicRoot), 'utf8'));
const projected = await projectReports(read);
const indexes = projectReportIndexes(projected);
const assets = { fetch: async request => {
  const path = new URL(request.url).pathname;
  assert.match(path, /^\/report-records\/index(?:-[a-z_]+)?\.json$/);
  return Response.json(path.endsWith('/index.json') ? { schema: 1, collections: Object.values(indexes).map(({rows, ...s}) => s) } : indexes[path.match(/index-(.+)\.json$/)[1]]);
} };
const state = (type, values = {}) => reportState(new URLSearchParams(values), type);

test('annual report projections carry valid dates for the three day-first publication inputs', () => {
  const expected = new Map([
    ['national_commission_for_aboriginal_and_torres_stra', '2026-05-21'],
    ['office_of_the_auditing_and_assurance_standards_boa_17974c4', '2026-05-21'],
    ['royal_australian_air_force_welfare_trust_fund', '2026-05-25'],
  ]);
  for (const { row, detail } of projected.filter(p => p.detail.report_type === 'annual_report')) {
    if (detail.date) assert.equal(new Date(detail.date).toISOString().slice(0, 10), detail.date);
    if (detail.year === '2024-25' && expected.has(detail.publisher.id)) {
      const want = expected.get(detail.publisher.id);
      assert.equal(detail.date, want); assert.equal(detail.record.published_on, want); assert.equal(row.date, want);
      assert.equal(indexes.annual_report.rows.find(b => b.id === detail.publisher.id).years.find(y => y.year === detail.year).date, want);
      expected.delete(detail.publisher.id);
    }
  }
  assert.equal(expected.size, 0);
});

test('compact indexes reconcile all records, omit detail payloads and preserve transcript counts', async () => {
  for (const [type, index] of Object.entries(indexes)) {
    const held = projected.filter(p => p.detail.report_type === type);
    assert.equal(index.count, held.length);
    assert.deepEqual(index, await read(`/report-records/index-${type}.json`));
    assert.equal(index.type, type);
    assert.ok(index.from <= index.to);
    for (const row of index.rows) {
      for (const key of ['record','findings','recommendations','facts','tables','citation','items']) assert.ok(!(key in row));
      if (type === 'annual_report') {
        for (const y of row.years) assert.ok(held.some(p => p.detail.slug === y.slug && p.detail.year === y.year && String(p.detail.publisher.portfolio || '').replace(/\s*\[i\]/gi, '').trim() === y.portfolio));
      } else {
        const detail = held.find(p => p.detail.slug === row.slug).detail;
        if (type === 'royal_commission') assert.equal(row.transcripts, detail.record.transcripts.length);
        if (type === 'integrity_report') assert.equal(row.transcripts, detail.record.transcripts?.count || 0);
      }
    }
    assert.ok(Buffer.byteLength(JSON.stringify(index)) < 700000);
  }
  assert.equal(indexes.annual_report.rows.reduce((n, b) => n + b.years.length, 0), indexes.annual_report.count);
});
test('builder writes its compact indexes in an isolated public tree', async () => {
  const root = await mkdtemp(join(tmpdir(), 'opax-report-index-'));
  try {
    for (const dir of ['royal-commissions','integrity-reports','annual-reports','agency-reports']) await cp(new URL(dir, publicRoot), join(root,dir), { recursive: true });
    await buildReportCatalog(root);
    const summary = JSON.parse(await readFile(join(root,'report-records/index.json'),'utf8'));
    assert.equal(summary.collections.length,4);
    assert.ok(summary.collections.every(c => !('rows' in c)));
    assert.deepEqual(JSON.parse(await readFile(join(root,'report-records/index-annual_report.json'),'utf8')), indexes.annual_report);
  } finally { await rm(root,{recursive:true,force:true}); }
});
test('queries match aliases, reporting years, combined filters and deterministic sorts with bounded pages', () => {
  for (const [type, q, pattern] of [['royal_commission','robodebt',/Robodebt/],['integrity_report','IBAC',/corruption/i],['annual_report','Defence 2024–25',/Defence/],['agency_report','APSC',/Public Service/]]) {
    const result = queryReports(indexes[type], state(type,{q}));
    assert.ok(result.total, q);
    assert.ok(result.rows.some(r => pattern.test(r.title) || pattern.test(r.body)),q);
    assert.ok(result.rows.length <= PAGE_SIZE);
  }
  const index = indexes.annual_report, body = index.rows.find(b=>b.title==='Department of Defence');
  const y = body.years[0];
  const found = queryReports(index,state('annual_report',{q:'Department of Defence',year:y.year,portfolio:y.portfolio,body_type:body.body_type}));
  assert.ok(found.rows.some(r=>r.title===body.title));
  assert.ok(found.rows.every(r=>r.years.every(v=>v.year===y.year && v.portfolio===y.portfolio)));
  const sorted = queryReports(index,state('annual_report',{sort:'title'}));
  assert.deepEqual(sorted.rows.map(r=>r.title),index.rows.map(r=>r.title).sort((a,b)=>a.localeCompare(b)).slice(0,PAGE_SIZE));
  const next = queryReports(index,state('annual_report',{sort:'title',page:'2'}));
  assert.ok(next.rows.every(r=>!sorted.rows.some(s=>s.id===r.id)));
  assert.equal(queryReports(index,state('annual_report',{page:'999999'})).page,Math.ceil(index.rows.length/PAGE_SIZE));
  for (const [type, value] of Object.entries(indexes)) for (const [key] of REPORT_COLLECTIONS[type].filters) assert.ok(reportOptions(value,key).length);
  for(const [type, keys] of [['integrity_report',{jurisdiction:'Vic',body:'Independent Broad-based Anti-corruption Commission'}],['agency_report',{jurisdiction:'Vic',year:'2025-26'}],['royal_commission',{jurisdiction:'Cth',status:'Final report held'}]]) {
    const result=queryReports(indexes[type],state(type,keys));assert.ok(result.total);
    assert.ok(result.rows.every(r=>Object.entries(keys).every(([k,v])=>r[k]===v)));
  }
});
test('each server page uses only its list index, contains record links and exposes GET controls and empty recovery', async () => {
  for(const type of [null,...Object.keys(REPORT_COLLECTIONS)]) {
    const path = type ? reportRoot(type) : '/official-reports';
    const page = await officialReportsPage(type,new URL('https://opax.com.au'+path),assets);
    assert.equal(page.status,200);assert.equal(page.noindex,false);assert.ok(page.card.title);
    assert.match(page.prerender,type ? /href="\/report\// : /or-collection/);
    if(type) {
      assert.match(page.prerender,/method="get"/);assert.match(page.prerender,/name="q"/);
      for(const [key] of REPORT_COLLECTIONS[type].filters) assert.ok(page.prerender.includes(`name="${key}"`));
      const filtered = await officialReportsPage(type,new URL('https://opax.com.au'+path+'?q=zzznomatchingreport'),assets);
      assert.equal(filtered.noindex,true);assert.match(filtered.prerender,/No (?:reports|inquiries) match/g);assert.match(filtered.prerender,/Clear search and filters/);
    }
    assert.doesNotMatch(page.prerender,/An association does not prove influence|—/);
  }
});
test('overview searches all four indexes only on demand, links to matching records and keeps each collection query', async () => {
  const requests = [];
  const traced = { fetch: request => { requests.push(new URL(request.url).pathname); return assets.fetch(request); } };
  const url = new URL('https://opax.com.au/official-reports');
  const home = await officialReportsPage(null, url, traced);
  const form = new JSDOM(home.prerender).window.document.querySelector('form[role=search]');
  assert.equal(form.method, 'get');
  assert.equal(form.getAttribute('action'), '/official-reports');
  assert.equal(form.elements.q.value, '');
  assert.deepEqual(requests, ['/report-records/index.json']);

  const q = 'Police';
  url.searchParams.set('q', q);
  requests.length = 0;
  const page = await officialReportsPage(null, url, traced);
  const d = new JSDOM(page.prerender, { url: url.href }).window.document;
  assert.equal(page.noindex, true);
  assert.equal(d.querySelector('[name=q]').value, q);
  assert.equal(requests.length, 5);
  assert.equal(new Set(requests).size, 5);
  let total = 0;
  for (const [type, index] of Object.entries(indexes)) {
    const group = d.querySelector('section[aria-labelledby="or-' + type + '"]');
    const expected = queryReports(index, { q });
    total += expected.reports;
    assert.ok(expected.total, type);
    assert.equal(group.querySelector('h2').textContent, REPORT_COLLECTIONS[type].title);
    assert.equal(group.querySelector('p').textContent, reportCount(expected, type));
    assert.equal(group.querySelector('a').getAttribute('href'), reportRoot(type) + '?q=Police');
    if (expected.total > 3) assert.match(group.querySelector('a').textContent, /View all matches/);
    const slugs = expected.rows.slice(0, 3).flatMap(r => type === 'annual_report' ? r.years.map(y => y.slug) : [r.slug]);
    assert.deepEqual([...group.querySelectorAll('.or-row a')].map(a => a.pathname), slugs.map(slug => '/report/' + slug));
  }
  assert.equal(d.querySelector('h2').textContent, total.toLocaleString('en-AU') + ' matching records in 4 collections');
  assert.equal(d.querySelector('.or-results-head a').pathname, '/official-reports');
  assert.equal(d.querySelector('.or-pagination'), null);
});

test('published annual titles and financial year variants open the same report from either finder', async () => {
  const slug = 'annual-report-australian-federal-police-2024-25';
  const report = projected.find(p => p.detail.slug === slug).detail;
  for (const q of [report.title, 'AFP annual reports 2024–2025', 'AFP FY2024/25', 'AFP FY 2024/2025', 'AFP financial year 2024 - 25']) {
    const url = new URL('https://opax.com.au/official-reports');
    url.searchParams.set('q', q);
    const page = await officialReportsPage(null, url, assets);
    const d = new JSDOM(page.prerender, { url: url.href }).window.document;
    assert.equal(d.querySelector('.or-years a')?.pathname, '/report/' + slug, q);
    const collection = new URL(d.querySelector('section[aria-labelledby="or-annual_report"] .or-results-head a').href);
    assert.equal(collection.searchParams.get('q'), q);
    const result = queryReports(indexes.annual_report, reportState(collection.searchParams, 'annual_report'));
    assert.equal(result.reports, 1, q);
    assert.equal(result.rows[0].years[0].slug, slug);
  }
  const annual = indexes.annual_report;
  assert.equal(queryReports(annual, { q: 'annual report' }).reports, annual.count);
  assert.equal(queryReports(annual, { q: 'AFP FY2024/2025', year: '2025-26' }).reports, 0);
  assert.equal(queryReports(annual, { q: 'AFP FY2024/2026' }).reports, 0);
  assert.equal(queryReports(annual, { q: 'AFP 2024-01-25' }).reports, 0);
  const agency = queryReports(indexes.agency_report, { q: 'Victoria Police FY2025–2026' });
  assert.ok(agency.rows.some(row => row.year === '2025-26' && row.title.includes('Victoria Police')));
});

test('jurisdiction codes find the same records as the jurisdiction selector without substring hits', () => {
  for (const type of ['agency_report', 'integrity_report', 'royal_commission']) {
    const index = indexes[type];
    for (const jurisdiction of reportOptions(index, 'jurisdiction')) {
      const expected = queryReports(index, { jurisdiction });
      for (const q of [jurisdiction.toLowerCase(), jurisdiction.toUpperCase()]) {
        const actual = queryReports(index, { q });
        assert.equal(actual.total, expected.total, type + ' ' + q);
        assert.deepEqual(actual.rows, expected.rows);
      }
    }
  }
  assert.equal(queryReports(indexes.annual_report, { q: 'Cth annual reports' }).reports, indexes.annual_report.count);
  assert.equal(queryReports(indexes.annual_report, { q: 'NT annual reports' }).reports, 0);
  assert.equal(queryReports(indexes.agency_report, { q: 'QLD', jurisdiction: 'Vic' }).total, 0);
  const payer = queryReports(indexes.agency_report, { q: 'WA Screenwest', funding: 'Grant expenses' });
  assert.ok(payer.rows.some(r => r.body.includes('Lotterywest') && r.jurisdiction === 'WA'));
  assert.deepEqual(payer.rows, queryReports(indexes.agency_report, { q: 'Screenwest', jurisdiction: 'WA', funding: 'Grant expenses' }).rows);
});

test('a jurisdiction search preserves legislation and named bodies in report titles', () => {
  for (const q of ['ACT police', 'ACT annual reports 2025']) {
    const hits = queryReports(indexes.agency_report, { q });
    assert.ok(hits.rows.every(r => r.jurisdiction === 'ACT'), q);
  }
  for (const q of ['Highways Act 1926', 'highways act', 'SA Highways Act 1926']) {
    const hits = queryReports(indexes.agency_report, { q });
    assert.ok(hits.rows.some(r => r.jurisdiction === 'SA' && r.title.includes('Highways Act 1926')), q);
  }
  const title = 'Aboriginal Investment NT Annual Report 2025-26';
  assert.ok(queryReports(indexes.annual_report, { q: title }).rows.some(r => r.years.some(y => y.title === title)));
});

test('agency annual reports match the requested reporting period, not a publication date or separate statutory return', () => {
  const index = indexes.agency_report, year = '2025-26';
  for (const q of ['SA annual reports FY2025/26', 'annual report 2025–2026 SA', 'sa annual reports financial year 2025 - 26', 'SA annual reports (2025/26)']) {
    const result = queryReports(index, { q });
    const expected = index.rows.filter(r => r.year === year && r.jurisdiction === 'SA' && /annual report/i.test(r.title));
    assert.ok(expected.length);
    assert.equal(result.total, expected.length, q);
    assert.ok(result.rows.every(r => expected.includes(r)));
  }
  assert.equal(queryReports(index, { q: 'annual reports 2025/26', year: '2025' }).total, 0);
  assert.equal(queryReports(index, { q: 'annual report 2025-26' }).total,
    index.rows.filter(r => r.year === year && /annual report/i.test(r.title)).length);
  const vcc = queryReports(index, { q: 'VCCMHW annual reports 2025/26' });
  assert.ok(vcc.rows.some(r => r.body.includes('Victorian Collaborative Centre') && r.year === year));
});

test('the reports overview and enhanced agency finder agree on NT annual reports', async () => {
  const q = 'NT annual reports';
  const page = await officialReportsPage(null, new URL('https://opax.com.au/official-reports?' + new URLSearchParams({ q })), assets);
  const doc = new JSDOM(page.prerender).window.document;
  const expected = queryReports(indexes.agency_report, { jurisdiction: 'NT', q: 'annual report' });
  assert.equal(doc.querySelector('h2').textContent, expected.total + ' matching records in 1 collection');
  const {dom, w, input, form} = await browserPage({type:'agency_report'});
  input.value = q;
  form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  await tick(20);
  assert.deepEqual([...w.document.querySelectorAll('.or-row h3 a')].map(a => a.pathname), expected.rows.map(r => '/report/' + r.slug));
  assert.equal(new URL(w.location).searchParams.get('q'), q);
  dom.window.close();
});

test('a distinctive annual title belongs only to the year that published it', () => {
  const result = queryReports(indexes.annual_report, { q: 'Connected by creativity' });
  assert.equal(result.reports, 1);
  assert.equal(result.rows[0].years[0].slug, 'annual-report-australia-council-2022-23');
  assert.equal(queryReports(indexes.annual_report, { q: 'Connected by creativity', year: '2023-24' }).total, 0);
});

test('the overview puts exact annual report titles ahead of incidental year matches', async () => {
  const url = new URL('https://opax.com.au/official-reports?q=Annual+Report+2024');
  const overview = await officialReportsPage(null, url, assets);
  const doc = new JSDOM(overview.prerender, { url: url.href }).window.document;
  const first = doc.querySelector('section[aria-labelledby="or-annual_report"] .or-years a');
  assert.equal(first.pathname, '/report/annual-report-asc-pty-ltd-2023-24');
});

test('overview distinguishes empty searches from unavailable indexes and escapes input', async () => {
  const url = new URL('https://opax.com.au/official-reports');
  for (const q of ['"><img src=x>zzznomatchingreport', '???']) {
    url.searchParams.set('q', q);
    const page = await officialReportsPage(null, url, assets);
    const d = new JSDOM(page.prerender).window.document;
    assert.equal(d.querySelector('[name=q]').value, q);
    assert.equal(d.querySelector('img, .or-row'), null);
    assert.match(d.querySelector('h2').textContent, /No matching records/);
    assert.equal(d.querySelectorAll('.or-collection').length, 4);
  }
  const unavailable = { fetch: request => request.url.endsWith('index-annual_report.json') ? new Response('', {status: 503}) : assets.fetch(request) };
  await assert.rejects(officialReportsPage(null, url, unavailable), /index unavailable/);
});

test('a related body can find a report whose publisher remains the reporting body', () => {
  const found = queryReports(indexes.agency_report, state('agency_report', { q: 'Gellung Warl' }));
  assert.ok(found.rows.some(row => row.body === 'Self-Determination Fund'));
});

test('row text and query state are escaped, pagination carries filters', () => {
  const index=structuredClone(indexes.agency_report);index.rows[0].title='<img src=x onerror=alert(1)>';
  const s=state('agency_report',{q:'',jurisdiction:index.rows[0].jurisdiction});
  const result=queryReports(index,s);const html=reportResultsHTML(result,'agency_report',s);
  assert.doesNotMatch(html,/<img/);
  const annual=queryReports(indexes.annual_report,state('annual_report',{sort:'title'}));
  assert.match(reportResultsHTML(annual,'annual_report',state('annual_report',{sort:'title'})),/sort=title&amp;page=2/);
});
const tick = ms => new Promise(r => setTimeout(r,ms));
async function browserPage({type='annual_report',query='',mobile=true}={}) {
  const url=new URL('https://opax.com.au'+reportRoot(type)+query);
  const page=await officialReportsPage(type,url,assets);
  const dom=new JSDOM(page.prerender,{url:url.href,runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window, calls=[];
  w.matchMedia=()=>({matches:mobile});w.shortDate=shortDate;
  w.fetch=async href=>{calls.push(href);return Response.json(indexes[type]);};
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  const model=(await readFile(new URL('official-reports-model.js',publicRoot),'utf8')).replace(/^import .*\n/gm,'').replaceAll('export ','');
  const client=(await readFile(new URL('official-reports.js',publicRoot),'utf8')).replace(/^import .*\n/,'');
  w.eval(model+'\n'+client);await tick(20);
  return {dom,w,calls,form:w.document.querySelector('form'),input:w.document.querySelector('[name=q]'),more:w.document.querySelector('.or-more')};
}
test('enhancement loads its index lazily, collapses unused mobile filters and counts active controls', async () => {
  const {dom,w,calls,input,more,form}=await browserPage();
  assert.equal(calls.length,0);assert.equal(more.open,false);
  assert.ok(w.document.querySelector('.or-live'));
  input.focus();await tick(20);assert.equal(calls.length,1);
  form.dispatchEvent(new w.Event('pointerdown',{bubbles:true}));await tick(20);assert.equal(calls.length,1);
  const year=form.querySelector('[name=year]');year.value='2024-25';year.dispatchEvent(new w.Event('change',{bubbles:true}));await tick(20);
  const sort=form.querySelector('[name=sort]');sort.value='title';sort.dispatchEvent(new w.Event('change',{bubbles:true}));await tick(20);
  assert.equal(more.querySelector('summary').textContent,'Filters and sort (2)');assert.equal(more.open,true);
  dom.window.close();
  for(const query of ['?q=Defence','?year=2024-25']) {
    const b=await browserPage({query});assert.equal(b.calls.length,1);
    assert.equal(b.more.open,query.includes('year'));b.dom.window.close();
  }
  const desktop=await browserPage({mobile:false});assert.equal(desktop.more.open,true);desktop.dom.window.close();
});
test('collection links preserve only the query on first load, live input, empty recovery and clear', async () => {
  const { dom, w, input } = await browserPage({ query: '?q=Police&year=2024-25&page=2&sort=title' });
  const links = [...w.document.querySelectorAll('.or-tabs a')];
  assert.equal(links.length, 5);
  for (const link of links) assert.equal(link.search, '?q=Police');
  assert.equal(links[0].pathname, '/official-reports');
  input.value = 'zzznomatch & another';
  input.dispatchEvent(new w.Event('input', { bubbles: true }));
  for (const link of links) assert.equal(link.search, '?q=zzznomatch+%26+another');
  await tick(180);
  assert.equal(w.document.querySelector('.or-empty a').href, links[0].href);
  w.document.querySelector('.or-empty [data-or-clear]').click();
  await tick(20);
  for (const link of links) assert.equal(link.search, '');
  dom.window.close();
});

test('a slow first index cannot overwrite a newer query or its collection links during debounce', async () => {
  const { dom, w, form, input } = await browserPage();
  let finish;
  w.fetch = () => new Promise(resolve => { finish = resolve; });
  input.value = 'Pol';
  form.dispatchEvent(new w.Event('submit', {bubbles:true, cancelable:true}));
  input.value = 'Police';
  input.dispatchEvent(new w.Event('input', {bubbles:true}));
  finish(Response.json(indexes.annual_report));
  await tick(20);
  assert.equal(input.value, 'Police');
  assert.equal(w.document.querySelector('.or-tabs a').search, '?q=Police');
  await tick(160);
  assert.equal(w.location.search, '?q=Police');
  dom.window.close();
});

test('typing replaces history; changes, submit and pagination push; Escape clears; popstate restores', async () => {
  const {dom,w,input,form,more}=await browserPage();
  const history=[];
  for(const method of ['pushState','replaceState']) {
    const original=w.history[method].bind(w.history);
    w.history[method]=(...args)=>{history.push(method);return original(...args);};
  }
  for(const q of ['Defence','Defence 2024-25']) {
    input.value=q;input.dispatchEvent(new w.Event('input',{bubbles:true}));await tick(180);
  }
  assert.deepEqual(history,['replaceState','replaceState']);
  assert.match(w.location.search,/q=Defence/);assert.match(w.document.querySelector('[data-or-results]').textContent,/Department of Defence/);
  assert.ok(w.document.querySelector('meta[name=robots]'));
  input.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));await tick(20);
  assert.equal(input.value,'');assert.equal(w.location.search,'');assert.equal(history.at(-1),'replaceState');
  form.querySelector('[name=year]').value='2024-25';form.querySelector('[name=year]').dispatchEvent(new w.Event('change',{bubbles:true}));await tick(20);
  assert.equal(history.at(-1),'pushState');assert.equal(more.querySelector('summary').textContent,'Filters and sort (1)');
  input.value='Defence';form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await tick(20);assert.equal(history.at(-1),'pushState');
  w.document.querySelector('[data-or-clear]').click();await tick(20);assert.equal(w.location.search,'');assert.equal(input.value,'');assert.equal(more.open,false);
  w.document.querySelector('[data-or-page]').click();await tick(20);assert.match(w.location.search,/page=2/);assert.equal(history.at(-1),'pushState');
  assert.equal(w.document.activeElement.id,'or-results-title');
  w.history.replaceState(null,'','?q=zzznomatch');w.dispatchEvent(new w.PopStateEvent('popstate'));await tick(20);
  assert.equal(input.value,'zzznomatch');assert.match(w.document.querySelector('[data-or-results]').textContent,/No reports match "zzznomatch"/);
  dom.window.close();
});

test('header data and generated footer HTML carry every ungated official collection link', async () => {
  await import('../public/navigation.js');
  const nav=globalThis.OpaxNavigation;
  const column=nav.groups.find(g=>g.id==='research').columns.find(c=>c.heading==='Official reports');
  assert.equal(column.section.href,'/official-reports');assert.equal(column.more,'All official reports');
  assert.deepEqual(column.links.map(l=>l.href),[...Object.keys(REPORT_COLLECTIONS).map(reportRoot),'/audit']);
  assert.ok(!nav.groups.find(g=>g.id==='research').columns.find(c=>c.heading==='Reports').links.some(l=>l.href==='/audit'));
  assert.ok(column.links.every(l=>!l.gate));assert.ok(!column.section.gate);
  for(const file of ['index.html','home.html','community.html','press.html']) {
    const html=await readFile(new URL(file,publicRoot),'utf8');
    const footer=html.split('<!-- nav:index:start -->')[1].split('<!-- nav:index:end -->')[0];
    for(const path of ['/official-reports',...Object.keys(REPORT_COLLECTIONS).map(reportRoot),'/audit']) assert.ok(footer.includes('href="'+path+'"'),file+path);
  }
});

test('crawl sitemaps and the search catalogue publish all five official report roots', async () => {
  const fs=await import('node:fs/promises');
  const files=await fs.readdir(new URL('crawl/sitemaps/',publicRoot));
  const staticFile=files.find(f=>/static.*xml/.test(f));
  const xml=await readFile(new URL('crawl/sitemaps/'+staticFile,publicRoot),'utf8');
  const {searchCatalog}=await import('../src/catalog-search.ts');
  const disk={fetch:async req=>{try{return new Response(await readFile(new URL(new URL(req.url).pathname.replace(/^\//,''),publicRoot)));}catch{return new Response('Missing',{status:404});}}};
  for(const path of ['/official-reports',...Object.keys(REPORT_COLLECTIONS).map(reportRoot)]) {
    assert.ok(xml.includes('https://opax.com.au'+path+'</loc>'),path);
    const title=path==='/official-reports'?'Official reports':Object.values(REPORT_COLLECTIONS).find(c=>path.endsWith('/'+c.path)).title;
    const results=await searchCatalog(new URL('https://opax.com.au/api/search-all?'+new URLSearchParams({q:title,kind:'page',per:'200'})),disk);
    assert.ok(results.results.some(r=>r.href===path),path);
  }
});

test('r1 server markup uses shared controls, linked cards, disclosure, sections and short dates', async () => {
  const overview=await officialReportsPage(null,new URL('https://opax.com.au/official-reports'),assets);
  const home=new JSDOM(overview.prerender).window.document;
  assert.equal(home.querySelectorAll('a.ui-card.or-collection').length,4);
  assert.equal(home.querySelectorAll('.or-collection h2.ui-card-title').length,4);
  assert.equal(home.querySelectorAll('.or-collection a,.or-browse').length,0);
  assert.match(home.querySelector('.or-source time').textContent,/\d{1,2} [A-Z][a-z]{2} 2026/);
  for(const type of Object.keys(REPORT_COLLECTIONS)) {
    const page=await officialReportsPage(type,new URL('https://opax.com.au'+reportRoot(type)),assets);
    const d=new JSDOM(page.prerender).window.document;
    assert.ok(d.querySelector('input.ui-input'));
    assert.ok([...d.querySelectorAll('select')].every(s=>s.matches('.ui-input') && s.closest('label.ui-filter-field')?.querySelector('.ui-filter-key')));
    assert.ok(d.querySelector('button.ui-button[data-variant="primary"]'));
    assert.ok(d.querySelector('details.or-more[open] .or-filters'));
    assert.ok(d.querySelector('section[data-or-results][aria-labelledby] ul.ui-list'));
    assert.equal(d.querySelector('.or-head').nextElementSibling.className,'or-tabs');
    if(type==='royal_commission') assert.equal(d.querySelector('.or-pagination'),null);
    if(type==='annual_report') {
      assert.ok([...d.querySelectorAll('[name=year] option')].some(o=>o.textContent==='2025–26' && o.value==='2025-26'));
      assert.ok([...d.querySelectorAll('.or-years a')].every(a=>!a.hasAttribute('aria-label') && a.querySelector('.visually-hidden')?.textContent.endsWith('annual report ')));
    }
  }
});
test('r1 rows keep newest portfolio, compact metadata, escaped empty queries and filtered denominators', async () => {
  const index=structuredClone(indexes.annual_report);
  index.rows=[{id:'example',title:'Example body',aliases:[],body_type:'Commonwealth Company',years:[{year:'2025-26',slug:'new',portfolio:'New portfolio'},{year:'2024-25',slug:'old',portfolio:'Old portfolio'}]}];index.count=2;
  const s=state('annual_report');const result=queryReports(index,s);
  const d=new JSDOM(reportResultsHTML(result,'annual_report',s)).window.document;
  assert.equal(d.querySelector('.or-row-meta').textContent,'New portfolio · Commonwealth Company');
  assert.equal(d.querySelector('.or-pagination'),null);
  // The denominator is every record the source published, counted from the source's own index (not a number fixed when
  // the test was written: the nightly runs these tests against each refresh, and a new report must not fail them).
  const inquiries=(await read('/royal-commissions/index.json')).commissions.length;
  const published=(await read('/integrity-reports/index.json')).meta.counts.records;
  assert.ok(inquiries>=23 && published>=738);
  const royal=state('royal_commission',{q:'robodebt'}),r=queryReports(indexes.royal_commission,royal);
  assert.equal(reportCount(r,'royal_commission'),`1 of ${inquiries} inquiries`);
  const integrity=state('integrity_report',{q:'Gloucester'}),i=queryReports(indexes.integrity_report,integrity);
  assert.ok(i.total>=1 && i.total<published);
  assert.equal(reportCount(i,'integrity_report'),`${i.total} of ${published.toLocaleString('en-AU')} reports`);
  const rows=reportResultsHTML(queryReports(indexes.royal_commission,state('royal_commission')),'royal_commission',state('royal_commission'));
  assert.doesNotMatch(rows,/Jurisdiction:|Date:|Years:|Date not held/);assert.match(rows,/Commission of inquiry/);
  const none=state('royal_commission',{q:'<img src=x>"&'});
  const empty=reportResultsHTML(queryReports(indexes.royal_commission,none),'royal_commission',none);
  assert.match(empty,/No inquiries match &quot;&lt;img src=x&gt;&quot;&amp;&quot;/);assert.doesNotMatch(empty,/<img/);
  const middle=state('integrity_report',{page:'3',jurisdiction:'Vic'});
  const pager=new JSDOM(reportResultsHTML(queryReports(indexes.integrity_report,middle),'integrity_report',middle)).window.document.querySelector('.or-pagination');
  assert.deepEqual([...pager.querySelectorAll('a')].map(a=>a.textContent),['First','Previous','Next','Last']);
  assert.ok([...pager.querySelectorAll('a')].every(a=>a.href.includes('jurisdiction=Vic')));
  assert.equal(reportFilterCount(state('annual_report',{q:'Defence',year:'2024-25',sort:'title'}),'annual_report'),2);
});
test('r1 indexes remove footnote markers and slug aliases without changing source records', () => {
  const annual=structuredClone(projected.find(p=>p.detail.report_type==='annual_report'));
  annual.detail.publisher.portfolio='Defence [i]';annual.detail.body='Example [i]';
  const cleaned=projectReportIndexes([annual]).annual_report.rows[0];
  assert.equal(cleaned.title,'Example');assert.equal(cleaned.years[0].portfolio,'Defence');assert.equal(annual.detail.publisher.portfolio,'Defence [i]');
  for(const index of Object.values(indexes)) for(const row of index.rows) {
    const derived=row.slug?.replace(/^(?:royal-commission|integrity-report|agency-report)-/,'').replaceAll('-',' ');
    assert.ok(!derived || !row.aliases.map(s=>s.toLowerCase()).includes(derived));
    if(index.type==='annual_report') assert.ok(row.years.every(y=>!y.portfolio.includes('[i]')));
  }
});
test('r1 catalogue CSS uses shared controls and tokens with no local dark theme or detail stylesheet', async () => {
  const css=await readFile(new URL('official-reports.css',publicRoot),'utf8');
  assert.doesNotMatch(css,/prefers-color-scheme|data-colour-scheme|var\(--[^,)]+,/);
  assert.doesNotMatch(css,/(?:padding|margin|gap)(?:-[\w-]+)?\s*:[^;}]*\d(?:px|rem)/);
  for(const file of ['tokens.css','style.css']) assert.doesNotMatch(await readFile(new URL(file,publicRoot),'utf8'),/data-colour-scheme="system"/);
});

test('funding searches find both sides, then narrow to the named party within the selected type', async () => {
  const index = indexes.agency_report, q = 'Screenwest';
  const both = queryReports(index, { q }).rows;
  assert.ok(both.some(r => r.body.includes('Screenwest')));
  const payer = both.find(r => r.body.includes('Lotterywest'));
  assert.deepEqual(payer.funding.map(f => f.type), ['Grant expenses']);
  assert.equal(queryReports(index, { q, funding: 'Funding received' }).rows.some(r => r.body.includes('Lotterywest')), false);
  const page = await officialReportsPage('agency_report', new URL('https://opax.com.au/official-reports/agency-reports?q=Screenwest'), assets);
  const dom = JSDOM.fragment(page.prerender);
  assert.ok(dom.querySelector('a[href="/agency-reports/funding.json"]'));
  assert.equal(dom.querySelector('a[href="/report/' + payer.slug + '#grant-expenditure"]').textContent, 'Grant expenses · Screenwest');
  const search = queryReports(index, { q: 'Cancer Council Victoria', funding: 'Funding approved' });
  assert.ok(search.rows.some(r => r.body.includes('Healthway')));
  assert.equal(queryReports(index, { q: 'Cancer Council Deakin', funding: 'Funding approved' }).total, 0);
});

test('leaving the search box to follow a result preserves the pressed link', async () => {
  const {dom,w,input}=await browserPage({type:'agency_report'});
  input.value='Deakin University';
  input.dispatchEvent(new w.Event('input',{bubbles:true}));
  await tick(230);
  const link=w.document.querySelector('a[href$="#funding-approved"]');
  assert.ok(link);
  input.dispatchEvent(new w.Event('change',{bubbles:true}));
  await tick(20);
  assert.ok(link.isConnected);
  dom.window.close();
});

test('agency report availability separates figures from catalogue entries and keeps the reader’s search', async () => {
  const index = indexes.agency_report;
  const rows = projected.map(p => p.detail).filter(d => d.report_type === 'agency_report');
  const label = 'Figures on OPAX';
  const catalogue = 'Catalogue entry only';
  const available = rows.filter(d => d.facts.length && d.record.status !== 'catalogue_only');
  assert.ok(available.length);
  assert.equal(queryReports(index, { status:label }).total, available.length);
  assert.equal(queryReports(index, { status:catalogue }).total, rows.filter(d => d.record.status === 'catalogue_only').length);
  const params = new URLSearchParams({status:label, jurisdiction:'SA'});
  const page = await officialReportsPage('agency_report', new URL('https://opax.com.au/official-reports/agency-reports?' + params), assets);
  const doc = new JSDOM(page.prerender).window.document;
  assert.equal(doc.querySelector('select[name=status]').value,label);
  assert.equal(doc.querySelectorAll('.or-row').length,Math.min(PAGE_SIZE, available.filter(d => d.jurisdiction === 'SA').length));
  assert.doesNotMatch(doc.querySelector('[data-or-results]').textContent,/Catalogue entry only/);
  const q = 'Screenwest';
  const filters = { q, status:catalogue, jurisdiction:'WA' };
  const result = queryReports(index, filters);
  assert.equal(result.total,0);
  const empty = new JSDOM(reportResultsHTML(result,'agency_report',filters)).window.document;
  assert.equal(empty.querySelector('[data-or-page]').getAttribute('href'),'/official-reports/agency-reports?q=Screenwest&jurisdiction=WA');
});

const disclosure = {
  ...projected.find(p => p.detail.report_type === 'annual_report').detail,
  headline: {
    consultancy: { contracts: 7, expenditure_thousands: 280519, scale_check: 'Check unit', codename: 'consultancy' },
    non_consultancy: { contracts: 14, expenditure_thousands: 2705766, scale_check: 'Check unit', codename: 'non_consultancy' },
  },
  tables: ['consultancy', 'non_consultancy'].map((kind, i) => ({
    title: kind, unit: "$'000 GST inclusive", source_url: 'https://www.transparency.gov.au/',
    rows: [{ kind, organisation: 'Supplier ' + i, expenditure_thousands: i ? 643199 : 117930 }],
  })),
};
const renderDisclosure = headline => new JSDOM(renderReport({ ...disclosure, headline })).window.document;

test('a contract unit check keeps the source cell and counts without asserting a dollar amount', () => {
  const doc = renderDisclosure(disclosure.headline);
  assert.doesNotMatch(doc.body.textContent, /\$280\.5 million|\$2\.71 billion/);
  for (const [key, label, count, value] of [
    ['consultancy','Consultancy contracts',7,'280,519'],
    ['non_consultancy','Non-consultancy contracts',14,'2,705,766'],
  ]) {
    const card = Array.from(doc.querySelectorAll('.rr-glance > div')).find(n => n.querySelector('dt').textContent===label);
    assert.equal(card.querySelector('.ui-stat-value').textContent,String(count));
    assert.match(card.textContent,/Expenditure unit unclear/);
    const detail = Array.from(doc.querySelectorAll('.rr-figure-group')).find(n=>n.querySelector('h3').textContent===label);
    assert.ok(detail.textContent.includes(value));
    assert.match(detail.textContent,/may be in dollars/);
    assert.equal(new URL(detail.querySelector('a').href).searchParams.get('system.codename'), disclosure.headline[key].codename);
  }
});

test('unflagged figures still show the unit conversion and an unknown contract count stays unknown', () => {
  const doc = renderDisclosure({consultancy:{expenditure_thousands:87,contracts:2},
    non_consultancy:{expenditure_thousands:54000,scale_check:'Check unit'}});
  assert.match(doc.body.textContent,/\$87,000/);
  assert.match(doc.body.textContent,/87 in \$'000/);
  assert.doesNotMatch(doc.body.textContent,/\$54 million/);
  assert.equal(doc.querySelectorAll('.rr-glance > div').length,1);
  assert.match(doc.body.textContent,/54,000/);
});

test('supplier tables keep the printed value and explain why the unit needs checking', () => {
  const doc = renderDisclosure(disclosure.headline);
  const tables = Array.from(doc.querySelectorAll('.rr-table-block'));
  const suppliers = tables.filter(el => el.textContent.includes('Supplier '));
  assert.equal(suppliers.length, 2);
  for (const [i, el] of suppliers.entries()) {
    assert.ok(el.textContent.includes(i ? '643,199' : '117,930'));
    assert.match(el.textContent, /Check the unit before comparing/);
    assert.ok(el.querySelector('a.rr-cite[href^="https://"]'));
  }
});

function agencyExample(facts) {
  const base = projected.find(p => p.detail.report_type === 'agency_report' && p.detail.facts.length).detail;
  const rows = facts.map((f, i) => ({ ...base.facts[0], note: null, ...f, source_url: 'https://example.org/report.pdf#page=' + (i + 1), page: i + 1 }));
  return new JSDOM(renderReport({ ...base, facts: rows })).window.document;
}

test('agency headlines never promote the first workforce group to an overall total', () => {
  const staff = { metric: 'staff_headcount', label: 'Total employees', unit: 'people', period: 'June 2026' };
  const rows = [
    { ...staff, value: 5231, value_as_published: '5,231', note: 'Public service employees' },
    { ...staff, value: 97323, value_as_published: '97,323', note: 'Teaching service staff' },
  ];
  for (const facts of [rows, rows.slice().reverse()]) {
    const doc = agencyExample(facts);
    const jump = doc.querySelector('.rr-summary a[href="#staff"]');
    assert.ok(jump);
    assert.doesNotMatch(doc.querySelector('.rr-summary').textContent, /5,231|97,323/);
    assert.equal(doc.querySelectorAll('#staff li.rr-fact').length, 2);
    for (const row of rows) assert.ok(doc.querySelector('#staff').textContent.includes(row.note));
  }
  const summary = agencyExample([rows[0]]).querySelector('.rr-glance');
  assert.match(summary.textContent, /June 2026/);
  assert.match(summary.textContent, /Public service employees/);
});

test('show separate published income lines and preserve non-numeric disclosures', () => {
  const income = { metric: 'total_income', label: 'Total income', unit: 'thousands_of_dollars' };
  const doc = agencyExample([
    { ...income, value: 108, value_as_published: '108' },
    { ...income, label: 'Total income from State Government', value: 34930, value_as_published: '34,930' },
    { metric: 'consultancy_total', unit: 'dollars', label: 'Expenditure', value: null, value_as_published: 'Nil' },
  ]);
  assert.deepEqual([...doc.querySelectorAll('.rr-glance dt')].map(el => el.textContent), [income.label, 'Total income from State Government']);
  assert.deepEqual([...doc.querySelectorAll('.rr-glance a')].map(el => el.hash), ['#page=1', '#page=2']);
  assert.equal(doc.querySelector('#consultancies .rr-fact-value').textContent, 'Nil');
});

test('a source-only annual report identifies the actual Portal download', () => {
  for (const [path, type] of [['assets/pay.zip?download=1','ZIP'], ['assets/data.CSV#rows','CSV'], ['items?system.codename=staff','JSON']]) {
    const url = 'https://previewapi.transparency.gov.au/delivery/' + path;
    const doc = new JSDOM(renderReport({ ...disclosure, record: { ...disclosure.record, url: null }, citation: { ...disclosure.citation, url } })).window.document;
    const link = doc.querySelector('.rr-source-title a');
    assert.equal(link.href, url);
    assert.ok(link.textContent.includes('(' + type + ')'), link.textContent);
  }
});
