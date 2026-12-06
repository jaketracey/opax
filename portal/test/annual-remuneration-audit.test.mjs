import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { build } from 'esbuild';
import { projectReports } from '../../scripts/build_report_catalog.mjs';

const built = await build({
  stdin: {
    contents: "export { tool } from './src/tools/annual-reports'; export { callTool } from './src/tools/index'; export { renderReport } from './src/report-records'; export { decodeRemunerationRow } from './test/fixtures/remuneration-app-decoder';",
    resolveDir: new URL('../', import.meta.url).pathname,
  },
  bundle: true, write: false, platform: 'node', format: 'esm',
});
const { tool, callTool, renderReport, decodeRemunerationRow } = await import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64'));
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

test('blank NFSA source cells carry per-cell reasons and sources on the web, Ask and MCP', async () => {
  const { corrections } = JSON.parse(await readFile(new URL('../../data/annual-report-value-corrections.json', import.meta.url), 'utf8'));
  const samples = [
    { id: 'tp-2020-21-2f5594e92c56b46b7ba5d6acb59ba6c0', field: 'superannuation', value: 12514 },
    { id: 'tp-2020-21-f6747b9639ba6a8b40ae4cfe5e55e014', field: 'total', value: 210088 },
  ];
  for (const sample of samples) {
    const correction = corrections.find(c => c.record_id === sample.id && c.field === sample.field);
    assert.equal(correction.raw, null);
    const report = (await reportData()).find(r => r.detail.tables.some(t => t.rows.some(row => row.record_id === sample.id)));
    const html = renderReport(report.detail);
    const printed = sample.value.toLocaleString('en-AU');
    const note = `Correction [${sample.field}]: `;
    assert.ok(html.includes(`${printed} <small>(Portal cell: blank)</small><span class="rr-cell-note">${note}`), 'blank original is marked beside its corrected cell');
    assert.ok(html.includes('Source cell was blank.'));
    assert.ok(html.includes(correction.source_url.replaceAll('&', '&amp;')));
    for (const ask of [false, true]) {
      const out = await callTool(env, 'annual_reports', { view: 'remuneration', record_id: sample.id }, ask);
      assert.equal(out.error, undefined);
      assert.equal(out.rows[0][sample.field], sample.value);
      const reason = out.rows[0].checks.find(c => c.startsWith(note));
      assert.ok(reason, `${ask ? 'Ask' : 'MCP'} lacks a per-cell correction`);
      for (const expected of [correction.reason, correction.source_url, correction.source_location, 'Source cell was blank.']) assert.ok(reason.includes(expected), expected);
      assert.ok(out.citations.find(c => c.remuneration)?.remuneration.checks.includes(reason));
      assert.ok(out.citations.find(c => c.remuneration)?.text.includes('Correction notes cover '));
      assert.ok(out.citations.find(c => c.remuneration)?.text.includes(sample.field.replaceAll('_', ' ')));
    }
  }
});

test('withdrawn averages retain their field, actual reason and source for web, Ask, MCP and old app readers', async () => {
  const id = 'tp-2022-23-7f9f06e0389946c2aa0d1982ec893433';
  const raw = (await asset('/annual-reports/remuneration-2022-23.json')).rows.find(r => r.record_id === id);
  const note = raw.checks.find(c => c.startsWith('Correction [base_salary]: '));
  assert.ok(note);
  assert.match(note, /APS and ADF|distinct.*populations/);
  assert.match(note, /Source: https:\/\//);
  const report = (await reportData()).find(r => r.detail.tables.some(t => t.rows.some(row => row.record_id === id)));
  const html = renderReport(report.detail);
  assert.ok(html.includes('Unknown <small>(Portal cell: 323733)</small><span class="rr-cell-note">Correction [base_salary]: '));
  for (const ask of [false, true]) {
    const out = await callTool(env, 'annual_reports', { view: 'bands', record_id: id }, ask);
    assert.equal(out.rows[0].averages.base_salary, null);
    assert.ok(out.rows[0].checks.includes(note));
  }
  const decoded = decodeRemunerationRow(raw);
  // Shipped 1.1.3/1.1.4 hide null monetary lines before consulting raw cells.
  // Their checks text still carries the field-specific explanation and source.
  assert.equal(decoded.averages.base_salary, null);
  assert.ok(decoded.checks.includes(note));
});

test('field-level provenance never pushes a corrected detail record out of the tool payload', async () => {
  const { corrections } = JSON.parse(await readFile(new URL('../../data/annual-report-value-corrections.json', import.meta.url), 'utf8'));
  const unique = new Map(corrections.map(c => [c.record_id, c]));
  for (const [id, correction] of unique) {
    const source = (await asset(`/annual-reports/remuneration-${correction.year}.json`)).rows.find(r => r.record_id === id);
    const result = await tool.handler(env, { view: source.kind.endsWith('_band') ? 'bands' : 'remuneration', record_id: id });
    assert.equal(result.rows.length, 1, `${id}: correction notes hid the detail record`);
    assert.ok(Buffer.byteLength(JSON.stringify(result)) <= 13700, id);
    for (const expected of (source.checks || []).filter(c => c.startsWith('Correction ['))) assert.ok(result.rows[0].checks.includes(expected), `${id}: correction provenance was dropped`);
  }
});

test('unknown dash totals and held corrections use plain language on web and tools', async () => {
  const id = 'tp-2021-22-d63b4f80aba2f3b59079a96019e84294';
  const result = await tool.handler(env, { view: 'remuneration', record_id: id });
  assert.equal(result.rows[0].total, null);
  assert.ok(result.rows[0].checks.some(c => c.includes('The total remains unknown; a column shift may be present.')));
  assert.ok(!result.rows[0].checks.includes('total_dash_not_stated'));
  const report = (await reportData()).find(r => r.detail.tables.some(t => t.rows.some(row => row.record_id === id)));
  assert.ok(renderReport(report.detail).includes('The total remains unknown; a column shift may be present.'));

  const held = structuredClone(await asset('/annual-reports/remuneration-2021-22.json'));
  const row = held.rows.find(r => r.record_id === id);
  row.checks.push('source_correction_held');
  const checked = await tool.handler({ ...env, asset: path => path.endsWith('remuneration-2021-22.json') ? Promise.resolve(held) : asset(path) }, { view: 'remuneration', record_id: id });
  const explanation = 'A source cell changed after review. Its correction is held, and the current source value is retained pending review.';
  assert.ok(checked.rows[0].checks.includes(explanation));
  assert.ok(!checked.rows[0].checks.includes('source_correction_held'));
  const page = structuredClone(report.detail);
  page.tables.find(t => t.rows.some(r => r.record_id === id)).rows.find(r => r.record_id === id).checks.push('source_correction_held');
  assert.ok(renderReport(page).includes(explanation));
});

test('yearly comparisons retain every Finance and Health year, citations and displayed-field correction evidence', async () => {
  for (const args of [
    { body: 'Department of Finance', position: 'Secretary' },
    { body: 'Department of Health', first_year: '2018-19', last_year: '2024-25' },
    { body: 'Department of Parliamentary Services' },
    { body: 'National Film and Sound Archive of Australia' },
  ]) {
    const out = await tool.handler(env, { view: 'top_by_year', ...args });
    assert.equal(out.rows.length, out.total, args.body);
    assert.equal(out.citations.length, 1);
    assert.equal(out.citations[0].related.length, out.rows.length);
    assert.equal(out.truncated, undefined);
    if (args.body === 'Department of Finance') assert.equal(out.rows.length, 8);
    if (args.body === 'Department of Health') assert.equal(out.rows.length, 7);
    for (const row of out.rows) {
      const source = (await asset(`/annual-reports/remuneration-${row.year}.json`)).rows.find(r => r.record_id === row.record_id);
      assert.equal(row.total, source.total);
      assert.equal(row.position, source.position);
      assert.equal('base_salary' in row, false, 'component amounts belong to the full detail, not this total comparison');
      for (const note of (source.checks || []).filter(c => /^Correction(?: held)? \[(?:total|position|name)\]: /.test(c))) assert.ok(row.checks.includes(note), note);
      for (const field of ['total', 'position']) if (Object.hasOwn(source.as_published || {}, field)) assert.equal(row.as_published[field], source.as_published[field]);
    }
  }
  const dps = await tool.handler(env, { view: 'top_by_year', body: 'Department of Parliamentary Services' });
  const repaired = dps.rows.find(r => r.year === '2020-21');
  assert.ok(repaired.checks.some(c => c.startsWith('Correction [total]: ')));
  assert.ok(!repaired.checks.some(c => c.startsWith('Correction [other_benefits]: ')));
  const detail = await tool.handler(env, repaired.follow_up);
  assert.equal(detail.rows[0].other_benefits, 3304);
  assert.ok(detail.rows[0].checks.some(c => c.startsWith('Correction [other_benefits]: ')));
});

test('every published body’s yearly comparison retains its complete rows and sole citation', async () => {
  const index = await asset('/annual-reports/index.json');
  for (const body of index.bodies) {
    const out = await tool.handler(env, { view: 'top_by_year', body: body.name });
    assert.ok(out.citations.length, body.name + ': citation lost');
    assert.equal(out.rows.length, out.total, body.name + ': comparison years dropped');
    assert.equal(out.truncated, undefined, body.name);
    assert.ok(Buffer.byteLength(JSON.stringify(out)) <= 13700, body.name);
  }
});

test('an oversized comparison explains the limit and preserves a citation instead of silently dropping years', async () => {
  const held = structuredClone(await asset('/annual-reports/remuneration-2020-21.json'));
  const file = held.tables;
  for (const row of held.rows) if (file[row.table_id].body === 'Department of Finance' && row.kind === 'kmp') row.checks = [
    `Correction [total]: ${'Detailed source evidence. '.repeat(600)} Source: https://source.test/report (page 1).`,
  ];
  const out = await tool.handler({ ...env, asset: path => path.endsWith('remuneration-2020-21.json') ? Promise.resolve(held) : asset(path) }, {
    view: 'top_by_year', body: 'Department of Finance', first_year: '2020-21', last_year: '2020-21',
  });
  assert.equal(out.truncated, true);
  assert.deepEqual(out.rows, []);
  assert.equal(out.citations.length, 1);
  assert.match(out.citations[0].text, /exceeds the response limit with its correction evidence/);
  assert.match(out.notes.join(' '), /narrow the reporting-year range/);
  assert.ok(Buffer.byteLength(JSON.stringify(out)) <= 13700);
});
