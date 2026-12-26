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
