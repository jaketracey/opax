// A 2020-21 pay figure with a footnote mark removed: the report page shows the corrected number with the cell as published
// beside it, and the tool says what was done in a plain sentence. Reads the built report records (as official-reports tests do).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { projectReports } from '../../scripts/build_report_catalog.mjs';

const compiled = await build({ stdin: { contents: "export {renderReport} from './src/report-records'; export {callTool} from './src/tools/index'; export {communityMcp} from './src/community-mcp'; export * from './src/remuneration-notes';", resolveDir: new URL('../', import.meta.url).pathname }, bundle: true, write: false, platform: 'node', format: 'esm' });
const api = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const readAsset = async path => JSON.parse(await readFile(new URL('../public' + path, import.meta.url), 'utf8'));
let reports;
const read = async path => path.startsWith('/report-records/')
  ? (await (reports ||= projectReports(readAsset))).find(r => '/report-records/' + r.detail.slug + '.json' === path).detail
  : readAsset(path);
const html = r => { const out = api.renderReport(r); return typeof out === 'string' ? out : JSON.stringify(out); };

test('the report page shows the corrected figure and the published cell', async () => {
  const dps = html(await read('/report-records/annual-report-department-of-parliamentary-services-2020-21.json'));
  assert.match(dps, /455,765 <small>\(Portal cell: \$4557653\)<\/small>/); assert.match(dps, /3,304 <small>\(Portal cell: \$33042\)<\/small>/);
  assert.doesNotMatch(dps, />\$4557653</, 'the fused cell is not shown as the figure');
  assert.match(dps, /Other benefits \/ Total: /);
  const iba = html(await read('/report-records/annual-report-indigenous-business-australia-2020-21.json'));
  assert.match(iba, /310,806 <small>\(Portal cell: 68 310806\)<\/small>/); assert.doesNotMatch(iba, />68 310806</);
  assert.match(iba, /Total: /);
  assert.match(iba, /financial statements/);
  // A cell that was only printed differently (a dollar sign, a stray dash) still shows as published.
  assert.match(dps, />\$420040</); assert.match(iba, />244217-</);
});

test('the tool identifies the repaired field, Portal cell, supporting evidence and incomplete components', async () => {
  const asset = path => read(path);
  const out = await api.callTool({ asset, origin: 'https://opax.test' }, 'annual_reports', { view: 'remuneration', body: 'Indigenous Business Australia', person: 'Moore', year: '2020-21' });
  assert.equal(out.rows[0].total, 310806); assert.equal(out.rows[0].as_published.total, '68 310806');
  assert.ok(out.rows[0].checks.some(c => c.includes('total (Portal cell: "68 310806")') && c.includes('financial statements') && c.includes('does not establish that all components reconcile')));
  assert.ok(api.remunerationNotes(out.rows[0].checks).some(n => n.fields.includes('total') && n.sourceUrl.startsWith('https://')));
  assert.ok(!out.rows[0].checks.some(c => /row then adds up/.test(c)), 'IBA base salary is still unknown');
  assert.doesNotMatch(JSON.stringify(out), /reference_mark_removed|68,310,806/);
  const row = out.rows[0], parts = ['base_salary', 'bonuses', 'other_benefits', 'superannuation', 'long_service_leave', 'other_long_term', 'termination'].reduce((n, k) => n + (row[k] ?? 0), 0);
  assert.notEqual(parts, row.total); assert.doesNotMatch(JSON.stringify(out), /row then adds up/);
  const index = await read('/annual-reports/index.json');
  assert.equal(index.meta.counts.kmp_reference_marks_removed, 6);
  assert.match(index.meta.caveats[0], /Documented source corrections/);
});

test('live public tools/list is identical to the complete frozen fixture', async () => {
  const token = 'opax_' + 'A'.repeat(43);
  const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))].map(v => v.toString(16).padStart(2, '0')).join('');
  const worker = {
    COMMUNITY_ENABLED: 'true', COMMUNITY_ORIGIN: 'https://opax.com.au', VIC_ELECTION_HUB_ENABLED: 'true', TABLE_DB: {},
    ASSETS: { async fetch(req) { return Response.json(await readAsset(new URL(req.url).pathname)); } },
    COMMUNITY_DB: { prepare(sql) { let args; return {
      bind(...values) { args = values; return this; },
      async first() {
        if (sql.startsWith('SELECT m.')) return args[0] === digest ? { id: 'fixture-member', key_id: 'fixture-key' } : null;
        if (sql.startsWith('INSERT INTO community_limits')) return { hits: 1 };
        throw Error('Unexpected SQL: ' + sql);
      },
      async run() { return { success: true }; },
    }; } },
  };
  const response = await api.communityMcp(new Request('https://opax.com.au/mcp', {
    method: 'POST', headers: { authorization: 'Bearer ' + token, accept: 'application/json, text/event-stream', 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
  }), worker, async () => { throw Error('Listing tools must not search the corpus'); });
  assert.equal(response.status, 200);
  const listed = (await response.json()).result.tools;
  const frozen = JSON.parse(await readFile(new URL('./fixtures/mcp-tools-list.json', import.meta.url), 'utf8'));
  assert.deepEqual(listed, frozen, 'tool names, order, descriptions, annotations and schemas must all stay unchanged');
});
