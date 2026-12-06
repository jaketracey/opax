import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { BASELINE_COMMIT, BODIES, YEARS, VIEWS, FIXTURE, DATA_CAP_BYTES, sampleArguments, auditPayload } from '../../scripts/audit_remuneration_payload.mjs';

const fixture = JSON.parse(await readFile(FIXTURE, 'utf8'));

test('the frozen main baseline covers 256 fixed arguments and 512 real Ask/MCP calls', () => {
  assert.equal(fixture.schema, 1);
  assert.equal(fixture.baseline.commit, BASELINE_COMMIT);
  assert.equal(fixture.baseline.arguments, 256);
  assert.equal(fixture.baseline.calls, 512);
  assert.equal(fixture.baseline.default_limit, 5);
  assert.equal(fixture.baseline.data_cap_bytes, DATA_CAP_BYTES);
  assert.equal(BODIES.length, 16); assert.equal(YEARS.length, 8); assert.equal(VIEWS.length, 2);
  assert.deepEqual(fixture.cases.map(({ key, args }) => ({ key, args })), sampleArguments());
  assert.equal(Object.keys(fixture.baseline.public_files).length, 9);
  for (const path of ['portal/src/tools/annual-reports.ts', 'portal/src/tools/index.ts', 'portal/src/tools/published-records.ts']) {
    assert.ok(fixture.baseline.source_files[path], `Missing frozen implementation provenance: ${path}`);
  }
  for (const source of [...Object.values(fixture.baseline.source_files), ...Object.values(fixture.baseline.public_files)]) {
    assert.match(source.sha256, /^[a-f0-9]{64}$/);
    assert.ok(Number.isInteger(source.bytes) && source.bytes > 0);
  }
  for (const sample of fixture.cases) for (const mode of ['ask', 'mcp']) {
    const expected = sample.expected[mode];
    assert.ok(Number.isInteger(expected.rows) && expected.rows >= 0 && expected.rows <= 5, sample.key);
    assert.ok(Number.isInteger(expected.bytes) && expected.bytes > 0 && expected.bytes <= DATA_CAP_BYTES, sample.key);
  }
  // These three previously visible result sets must not silently shrink as
  // detailed correction notes are added. The default page size stays five.
  for (const [key, count] of [['NFSA:2020-21:remuneration', 4], ['Defence:2024-25:bands', 5], ['RBA:2021-22:remuneration', 5]]) {
    const sample = fixture.cases.find(c => c.key === key);
    assert.ok(sample, key);
    assert.equal(sample.expected.mcp.rows, count, key);
    assert.equal(sample.expected.ask.rows, count, key);
  }
});

test('all fixed-sample calls retain main row counts, Ask/MCP parity and the canonical data budget', async () => {
  const sourceRows = new Map();
  for (const year of YEARS) {
    const source = JSON.parse(await readFile(new URL(`../public/annual-reports/remuneration-${year}.json`, import.meta.url), 'utf8'));
    for (const row of source.rows) sourceRows.set(row.record_id, { row, table: source.tables[row.table_id] });
  }
  const components = ['base_salary', 'bonuses', 'other_benefits', 'superannuation', 'long_service_leave', 'other_long_term', 'termination'];
  const result = await auditPayload(fixture, { onResult(sample, mode, payload) {
    for (const row of payload.rows) {
      const held = sourceRows.get(row.record_id);
      assert.ok(held, `${sample.key} ${mode}: unknown record`);
      assert.equal(row.follow_up.record_id, row.record_id);
      assert.match(row.source_url, /^https?:\/\//);
      if (row.kind === 'kmp') {
        for (const field of [...components, 'total']) assert.equal(row[field], held.row[field] ?? null, `${sample.key}: lost ${field}`);
        const citation = payload.citations.find(c => c.remuneration?.record_id === row.record_id);
        assert.ok(citation, `${sample.key}: lost structured remuneration citation`);
        for (const field of components) assert.equal(citation.remuneration.components[field], held.row[field] ?? null, `${sample.key}: citation lost ${field}`);
      } else {
        for (const field of ['total', 'base_salary']) assert.equal(row.averages[field], held.row.averages[field] ?? null, `${sample.key}: lost average ${field}`);
        assert.equal(row.count, held.row.count ?? null);
      }
      if (held.row.as_published) assert.deepEqual(row.as_published, held.row.as_published, `${sample.key}: lost original source cells`);
      if (held.table.source_file) {
        assert.equal(row.source_file, held.table.source_file);
        assert.equal(row.source_row, held.row.source_row ?? null);
      }
      for (const note of (held.row.checks ?? []).filter(c => c.includes('Source: https://'))) {
        assert.ok(row.checks?.includes(note), `${sample.key}: lost correction reason or supporting source`);
      }
    }
  } });
  assert.equal(result.arguments, 256);
  assert.equal(result.calls, 512);
  assert.equal(result.failures.length, 0,
    `${result.failures.length} regressions across ${result.calls} calls; first 8: ${JSON.stringify(result.failures.slice(0, 8))}`);
  assert.ok(result.max_bytes <= DATA_CAP_BYTES);
});
