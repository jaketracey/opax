import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { build } from 'esbuild';
import { projectReports } from '../../scripts/build_report_catalog.mjs';

const built = await build({
  stdin: {
    contents: "export { tool } from './src/tools/annual-reports'; export { renderReport } from './src/report-records'; export { decodeRemunerationRow } from './test/fixtures/remuneration-app-decoder';",
    resolveDir: new URL('../', import.meta.url).pathname,
  },
  bundle: true, write: false, platform: 'node', format: 'esm',
});
const { tool, renderReport, decodeRemunerationRow } = await import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64'));
let projectedReports;
const reportData = () => projectedReports ||= projectReports(async path => JSON.parse(await readFile(new URL('../public' + path, import.meta.url), 'utf8')));
const cache = new Map();
async function asset(path) {
  assert.match(path, /^\/annual-reports\/[a-z0-9-]+\.json$/);
  if (!cache.has(path)) cache.set(path, JSON.parse(await readFile(new URL('../public' + path, import.meta.url), 'utf8')));
  return cache.get(path);
}
const env = { asset, origin: 'https://opax.test' };
const mooreId = 'tp-2020-21-96177e4ed16aa634bedd1a89e7d3d1a2';

test('IBA corrected remuneration reaches public detail, Ask detail and citations', async () => {
  const source = (await asset('/annual-reports/remuneration-2020-21.json')).rows.find(r => r.record_id === mooreId);
  assert.equal(source.total, 310806);
  for (const ask of [false, true]) {
    const result = await tool.handler({ ...env, ask }, { view: 'remuneration', record_id: mooreId });
    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].name, 'Kirsty Moore');
    assert.equal(result.rows[0].total, source.total);
    assert.equal(result.citations.find(c => c.remuneration)?.remuneration.total, 310806);
    assert.ok(!JSON.stringify(result).includes('68310806'));
  }
});

test('IBA corrected row is excluded from million-dollar rankings', async () => {
  const filtered = await tool.handler(env, { view: 'remuneration', year: '2020-21', body: 'Indigenous Business Australia', min_total: 1000000, limit: 8 });
  assert.ok(!filtered.rows.some(r => r.record_id === mooreId));
  const ranked = await tool.handler(env, { view: 'remuneration', year: '2020-21', body: 'Indigenous Business Australia', limit: 8 });
  const moore = ranked.rows.find(r => r.record_id === mooreId);
  assert.ok(moore);
  assert.equal(moore.total, 310806);
  const national = await tool.handler(env, { view: 'remuneration', year: '2020-21', min_total: 1000000, limit: 8 });
  assert.ok(national.rows.length);
  assert.ok(national.rows.every(r => r.total >= 1000000 && r.record_id !== mooreId));
});

test('all remuneration rows satisfy the frozen shipped 1.1.3/1.1.4 table decoder', async () => {
  const files = (await readdir(new URL('../public/annual-reports/', import.meta.url))).filter(f => /^remuneration-.*\.json$/.test(f));
  let rows = 0;
  for (const file of files) {
    for (const row of (await asset('/annual-reports/' + file)).rows) {
      assert.doesNotThrow(() => decodeRemunerationRow(row), `${file} ${row.record_id}`);
      rows++;
    }
  }
  assert.ok(rows > 23000);
  // The released decoder accepts cents, and rejects values changing to strings.
  const sample = { record_id: 'probe', table_id: 'probe', kind: 'kmp', total: 381744.01 };
  assert.equal(decodeRemunerationRow(sample).total, 381744.01);
  assert.throws(() => decodeRemunerationRow({ ...sample, total: '381744.01' }));
});

test('report pages and the app report API project every reviewed correction unchanged', async () => {
  // projectReports is the production builder for both web report pages and the
  // app's /api/report records; the injected reader keeps the check offline.
  const projected = await reportData();
  const reportRows = new Map(projected.filter(r => r.detail.report_type === 'annual_report')
    .flatMap(r => r.detail.tables.flatMap(table => table.rows.map(row => [row.record_id, row]))));
  const { corrections } = JSON.parse(await readFile(new URL('../../data/annual-report-value-corrections.json', import.meta.url), 'utf8'));
  assert.ok(corrections.length > 0);
  for (const correction of corrections) {
    const projectedRow = reportRows.get(correction.record_id);
    assert.ok(projectedRow, `No app/page row for ${correction.record_id}`);
    const rawRow = (await asset(`/annual-reports/remuneration-${correction.year}.json`)).rows.find(row => row.record_id === correction.record_id);
    assert.deepEqual(projectedRow, rawRow);
    const target = ['position', 'band', 'count'].includes(correction.field) ? projectedRow : projectedRow.averages || projectedRow;
    assert.equal(target[correction.field], correction.after, `${correction.record_id} ${correction.field}`);
    assert.doesNotThrow(() => decodeRemunerationRow(projectedRow));
  }
  assert.equal(reportRows.get(mooreId).total, 310806);
});

test('rendered pay cells show corrected values and retain the wrong Portal cell as provenance', async () => {
  const reports = await reportData();
  const aspi = reports.find(r => r.detail.tables.some(t => t.rows.some(row => row.record_id === 'tp-2022-23-262165f0504c4d0fa76135c3074e1328')));
  const rendered = JSON.stringify(renderReport(aspi.detail));
  assert.match(rendered, /288,679\.51 <small>\(Portal cell: 28867951\)/);
  assert.doesNotMatch(rendered, />28,867,951</);
  const defence = reports.find(r => r.detail.tables.some(t => t.rows.some(row => row.record_id === 'tp-2022-23-7f9f06e0389946c2aa0d1982ec893433')));
  const bands = JSON.stringify(renderReport(defence.detail));
  assert.match(bands, /Unknown <small>\(Portal cell: 323733\)/);
  assert.match(bands, /APS and ADF averages are published separately/);
});

test('bands return source-correct totals, unknown combined averages and aggregate labels', async () => {
  const dfat = await tool.handler(env, { view: 'bands', record_id: 'tp-2024-25-dea7e124f8ab45bb9afdb16c4508b899' });
  assert.equal(dfat.rows[0].averages.total, 269648);
  const defence = await tool.handler(env, { view: 'bands', record_id: 'tp-2022-23-7f9f06e0389946c2aa0d1982ec893433' });
  assert.equal(defence.rows[0].averages.base_salary, null);
  assert.ok(defence.rows[0].checks.some(c => /no combined average is published/.test(c)));
  const docs = await asset('/annual-reports/remuneration-2022-23.json');
  const aggregate = docs.rows.find(r => r.kind.endsWith('_band') && r.band === 'Total');
  assert.ok(aggregate);
  const total = await tool.handler(env, { view: 'bands', record_id: aggregate.record_id });
  assert.match(total.rows[0].unit, /not a per-person average/);
  assert.ok(total.citations.some(c => /not an additional head count/.test(c.text)));
});
