import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const compiled = await build({
  stdin: { contents: "export {callTool} from './src/tools/index'", resolveDir: new URL('../', import.meta.url).pathname },
  bundle: true, write: false, platform: 'node', format: 'esm',
});
const { callTool } = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const data = JSON.parse(await readFile(new URL('../public/government-finance/data.json', import.meta.url), 'utf8'));
const env = { asset: async path => { assert.equal(path, '/government-finance/data.json'); return data; } };
const finance = (args, ask = true) => callTool(env, 'public_finances', { dataset: 'government_finance', ...args }, ask);

test('Ask ranks published function divisions separately from their groups and all-function total', async () => {
  const args = { query: 'expenses by function', rank: 'largest', financial_year: '2024-25', limit: 5 };
  const divisions = data.function_rows.filter(r => r.reference_year === args.financial_year && r.measure === 'expenses_by_function'
    && r.function_level === 'division' && typeof r.value === 'number').sort((a, b) => b.value - a.value);
  const ranked = await finance(args);
  assert.equal(ranked.total, divisions.length);
  assert.match(ranked.notes.join(' '), /expenses by function.*division/);
  assert.deepEqual(ranked.rows.map(r => [r.workbook, r.cell, r.value]), divisions.slice(0, ranked.rows.length).map(r => [r.workbook, r.cell, r.value]));
  assert.ok(ranked.rows.every(r => r.function_level === 'division'));
  const last = await finance({ ...args, offset: divisions.length - 1 });
  assert.equal(last.rows.length, 1);
  assert.equal(last.rows[0].value, divisions.at(-1).value);
  assert.equal(last.next_offset, null);
  const detail = await finance(ranked.rows[0].follow_up, false);
  assert.equal(detail.rows[0].source_url, divisions[0].source_url);
  assert.equal(detail.rows[0].cell, divisions[0].cell);
});

test('Ask ranks education purposes without the published education total and still finds specific subgroups', async () => {
  const ranked = await finance({ query: 'education operating expenses', rank: 'smallest' });
  const groups = data.function_rows.filter(r => r.reference_year === data.release && r.measure === 'education_operating_expenses'
    && r.function_level === 'group' && typeof r.value === 'number');
  assert.equal(ranked.total, groups.length);
  assert.equal(ranked.rows[0].value, Math.min(...groups.map(r => r.value)));
  assert.ok(ranked.rows.every(r => r.function_level === 'group'));
  const subgroup = await finance({ query: 'hospital services', rank: 'largest' });
  assert.ok(subgroup.rows.length > 0);
  assert.ok(subgroup.rows.every(r => r.function_level === 'group' && r.group === 'Hospital services'));
});

test('ABS lookups use the measured year across headline and purpose rows, independently of release', async () => {
  const all = [...data.rows, ...data.function_rows];
  for (const year of new Set(all.map(r => r.reference_year))) {
    const result = await finance({ query: year, release: data.release }, false);
    assert.equal(result.total, all.filter(r => r.reference_year === year).length);
    assert.ok(result.rows.every(r => r.reference_year === year && r.release === data.release));
  }
  const ranked = await finance({ query: 'revenue FY 2015–16', rank: 'largest' });
  const top = data.rows.filter(r => r.reference_year === '2015-16' && r.measure === 'revenue').sort((a,b) => b.value - a.value)[0];
  assert.equal(ranked.rows[0].value, top.value);
  assert.equal(ranked.rows[0].source_url, top.source_url);
  assert.match(ranked.citations[0].text, /2015-16; release 2024-25/);
  const education = await finance({ query: 'school education 2017/18' }, false);
  assert.ok(education.total > 0 && education.rows.every(r => r.group === 'School education' && r.reference_year === '2017-18'));
  assert.equal((await finance({ query: 'net debt 2015-16' }, false)).total, 0);
});

test('Public finance keeps ABS totals and source receipts available without treating HTTP status as a financial basis', async () => {
  const totals = await finance({ query: 'total expenses by function', financial_year: '2024-25', entity: 'all levels of government' }, false);
  assert.ok(totals.rows.some(r => r.function_level === 'total'));
  const debt = await finance({ query: 'net debt', financial_year: '2024-25' }, false);
  assert.equal(debt.total, 6);
  assert.equal(debt.rows[0].status, 200);
  assert.match(debt.rows[0].summary, /as at 2025-06-30/);
  assert.match(debt.rows[0].summary, /release 2024-25/);
  assert.match(debt.rows[0].summary, /Table_15!B15/);
  assert.doesNotMatch(debt.rows[0].summary, /; 200\./);
  assert.doesNotMatch(debt.citations[0].text, /; 200\./);
});

test('Advertising search distinguishes reporting years from titles and retains cost qualifications in citations', async () => {
  const adData = JSON.parse(await readFile(new URL('../public/gov-advertising/data.json', import.meta.url), 'utf8'));
  const ads = args => callTool({ asset: async () => adData }, 'public_finances', { dataset: 'advertising', ...args });
  const buy = await ads({ query: 'In-venue convenience advertising 2018–19 media buy' });
  assert.equal(buy.total, 1);
  assert.equal(buy.rows[0].financial_year, '2018-19');
  assert.match(buy.citations[0].text, /print costs included/);
  assert.ok(buy.citations[0].text.includes(buy.rows[0].campaign_period));
  const exhibit = await ads({ query: 'Revolutions', financial_year: '2018-19', limit: 1 });
  const detail = await ads(exhibit.rows[0].follow_up);
  for (const result of [exhibit, detail]) {
    const [row] = result.rows;
    assert.equal(row.campaign_period, 'March 2019 - ongoing*');
    assert.ok(result.citations[0].text.includes(row.period_note));
    assert.match(result.citations[0].text, /2017–18 ended before the listed start date/);
    assert.ok(result.citations[0].text.includes(row.source_locator));
  }
  const named = await ads({ query: '2016–17 Summer campaign' });
  assert.equal(named.total, 5);
  assert.ok(named.rows.every(r => r.financial_year === '2017-18' && r.campaign === '2016–17 Summer campaign'));
  const annual = await ads({ query: 'published total 2023-24' });
  assert.equal(annual.total, adData.rows.filter(r => r.financial_year === '2023-24' && r.record_kind === 'published total').length);
  assert.ok(annual.rows.every(r => r.financial_year === '2023-24'));
});

test('Advertising release filters select the report year and distinguish cost categories from advertiser totals', async () => {
  const adData = JSON.parse(await readFile(new URL('../public/gov-advertising/data.json', import.meta.url), 'utf8'));
  const ads = args => callTool({ asset: async path => { assert.equal(path, '/gov-advertising/data.json'); return adData; } },
    'public_finances', { dataset: 'advertising', ...args });
  const result = await ads({ query: 'SafeScript', release: '2018-19', limit: 8 });
  assert.equal(result.total, 6);
  const rows = [...result.rows];
  if (result.next_offset != null) rows.push(...(await ads({ query: 'SafeScript', release: '2018-19', offset: result.next_offset })).rows);
  const costs = rows.filter(r => r.record_kind === 'campaign cost');
  assert.equal(costs.length, 5);
  assert.ok(costs.every(r => r.summary.includes(r.category) && r.summary.includes('SafeScript')));
  const total = rows.find(r => r.record_kind === 'advertiser');
  assert.match(total.summary, /advertiser total/i);
  assert.ok(total.summary.includes(total.entity));
  assert.doesNotMatch(total.summary, /SafeScript/i);
  const differentYears = adData.rows.find(r => r.report_year && r.financial_year !== r.report_year);
  const vintage = await ads({ release: differentYears.report_year, financial_year: differentYears.financial_year });
  assert.ok(vintage.rows.length > 0);
  assert.ok(vintage.rows.every(r => r.report_year === differentYears.report_year && r.financial_year === differentYears.financial_year
    && r.summary.includes('report ' + r.report_year) && r.summary.includes(r.financial_year)));
  const totals = await ads({ query: 'published total', financial_year: '2024-25' });
  assert.ok(totals.rows.some(r => /published total/i.test(r.summary) && r.summary.includes(r.table_heading)));
});

test('Budget rows distinguish actual net debt, estimates and projections for the measured year across releases', async () => {
  const budget = JSON.parse(await readFile(new URL('../public/budget/data.json', import.meta.url), 'utf8'));
  const lookup = (args, ask = false) => callTool({ asset: async path => { assert.equal(path, '/budget/data.json'); return budget; } },
    'public_finances', { dataset: 'federal_budget', ...args }, ask);
  const debt = budget.aggregates.filter(r => r.metric === 'net_debt');
  const year = '2025-26';
  const actual = debt.filter(r => r.fiscal_year === year && r.status === 'actual');
  assert.ok(actual.length > 0 && debt.some(r => r.fiscal_year !== year && r.release_year === year && r.status === 'actual'));
  const out = await lookup({ query: 'actual net debt 2025–26', rank: 'largest' }, true);
  assert.equal(out.total, actual.length);
  assert.ok(out.rows.every(r => r.status === 'actual' && r.fiscal_year === year));
  const original = actual.find(r => r.source_url === out.rows[0].source_url && r.pdf_page === out.rows[0].pdf_page);
  assert.ok(original);
  assert.ok(out.citations[0].text.includes('PDF page ' + original.pdf_page));
  assert.ok(out.citations[0].text.includes(original.table_id.split(':')[0]));
  assert.doesNotMatch(out.citations[0].text, /2015[-–]16|303,467/);
  const balance = await lookup({ query: 'actual underlying cash balance 2023-24' });
  assert.equal(balance.total, budget.aggregates.filter(r => r.fiscal_year === '2023-24' && r.metric === 'underlying_cash_balance' && r.status === 'actual').length);
  assert.ok(balance.rows.every(r => r.metric === 'underlying_cash_balance'));
  const byRelease = await lookup({ query: 'net debt 2025-26-fbo' });
  assert.equal(byRelease.total, debt.filter(r => r.release === '2025-26-fbo').length);
  assert.ok(byRelease.rows.every(r => r.release === '2025-26-fbo'));
  const detail = await lookup(out.rows[0].follow_up);
  assert.equal(detail.rows[0].value, out.rows[0].value);
  assert.equal(detail.rows[0].release, out.rows[0].release);
  for (const [status, query] of [['actual', 'actuals'], ['estimate', 'estimated'], ['projection', 'projections']]) {
    const matches = await lookup({ query: query + ' net debt' });
    assert.equal(matches.total, debt.filter(r => r.status === status).length);
    assert.ok(matches.rows.every(r => r.status === status));
  }
  const forecast = await lookup({ query: 'net debt estimates', financial_year: year, release: '2024-25' });
  assert.ok(forecast.total > 0);
  assert.ok(forecast.rows.every(r => r.fiscal_year === year && r.status === 'estimate' && r.release === '2024-25'));
  const mixed = await lookup({ query: 'net debt', financial_year: year, rank: 'largest' }, true);
  assert.equal(mixed.total, debt.filter(r => r.fiscal_year === year).length);
  assert.match(mixed.notes.join(' '), /multiple types of figures \(actual, estimate\)/);
  const forward = await lookup({ query: 'actual net debt', financial_year: '2099-00' });
  assert.equal(forward.total, 0);
});

test('SA historical budget matches the printed column while keeping the workbook and cell in the citation', async () => {
  const budget = JSON.parse(await readFile(new URL('../public/sa-budget/data.json', import.meta.url), 'utf8'));
  const out = await callTool({ asset: async path => { assert.equal(path, '/sa-budget/data.json'); return budget; } },
    'public_finances', { dataset: 'sa_budget', query: 'net debt estimated result', financial_year: '2014-15' });
  assert.ok(out.rows.length > 0);
  assert.ok(out.rows.every(r => r.status_as_published === 'Estimated Result' && r.estimate_or_actual === 'estimate'));
  assert.match(out.citations[0].text, /Estimated Result/);
  assert.match(out.citations[0].text, /2015-16 Budget/);
  assert.ok(out.citations[0].text.includes(out.rows[0].sheet + '!' + out.rows[0].cell));
});

const treasury = JSON.parse(await readFile(new URL('../public/tax-expenditures/data.json', import.meta.url), 'utf8'));
const tax = (args, ask = false) => callTool({ asset: async path => { assert.equal(path, '/tax-expenditures/data.json'); return treasury; } },
  'public_finances', { dataset: 'tax_expenditures', ...args }, ask);

test('Treasury ranks only the requested concession and keeps combined estimates separate', async () => {
  const ranked = await tax({ query: 'a1', financial_year: '2025-26', rank: 'largest' }, true);
  assert.equal(ranked.total, 1);
  assert.equal(ranked.rows[0].item_id, 'A1');
  assert.equal(ranked.rows[0].value, 4);
  assert.match(ranked.citations[0].text, /\bA1\b.*4 AUD million.*Revenue forgone estimates!G2/);
  for (const query of ['C2', 'C2+C3', 'C1', 'C1+C4', 'A10']) {
    const result = await tax({ query: query + ' FY 2026–27', release: '2025-26' });
    assert.equal(result.total, 1, query);
    const row = treasury.rows.find(r => r.item_id === query && r.measure_year === '2026-27');
    const detail = await tax(result.rows[0].follow_up);
    assert.equal(detail.rows[0].item_id, row.item_id);
    assert.equal(detail.rows[0].value, row.value);
    assert.equal(detail.rows[0].cell, row.cell);
    assert.equal(detail.citations[0].url, row.source_url);
    assert.match(detail.citations[0].text, /2026-27.*statement 2025-26/i);
  }
  const slashed = await tax({ query: '2025/26 A1' });
  assert.equal(slashed.total, 1);
  assert.equal(slashed.rows[0].record_id, ranked.rows[0].record_id);
  const pair = await tax({ query: 'C2 + C3 2025-26' });
  assert.equal(pair.total, 1);
  assert.equal(pair.rows[0].item_id, 'C2+C3');
  const withheld = await tax({ query: 'G8 2025-26' });
  assert.equal(withheld.total, 0);
  assert.match(withheld.notes.join(' '), /does not establish a zero/);
});

test('Treasury searches keep source markers and show the statement year separately from later estimates', async () => {
  for (const [query, marker] of [['unquantifiable', '*'], ['non-zero rounded to zero', '..'], ['included in B72', '-']]) {
    const matches = await tax({ query });
    assert.equal(matches.total, treasury.rows.filter(r => r.estimate_status.includes(query)).length);
    assert.ok(matches.total > 0 && matches.rows.every(r => r.value === null && r.source_value === marker));
  }
  assert.equal((await tax({ query: 'included in B7' })).total, 0);
  assert.equal((await tax({ query: 'A1 A10' })).total, 0);
  for (const marker of ['*', '..', '-']) {
    const result = await tax({ query: marker + ' 2025-26' });
    const expected = treasury.rows.filter(r => r.measure_year === '2025-26' && r.source_value === marker);
    assert.equal(result.total, expected.length);
    assert.ok(result.total > 0 && result.rows.every(r => r.value === null && r.source_value === marker));
  }
  const ranked = await tax({ rank: 'largest' }, true);
  assert.equal(ranked.rows[0].measure_year, treasury.statement);
  assert.match(ranked.notes.join(' '), /the statement year/);
  assert.doesNotMatch(ranked.notes.join(' '), /latest year held/);
  for (const query of ['A17', 'A20']) {
    const result = await tax({ query, financial_year: treasury.statement });
    assert.doesNotMatch(result.rows[0].title, /_x00/);
    assert.doesNotMatch(result.citations[0].text, /x00/);
  }
});
