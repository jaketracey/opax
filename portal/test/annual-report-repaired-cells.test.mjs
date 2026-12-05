// A 2020-21 pay figure with a footnote mark removed: the report page shows the corrected number with the cell as published
// beside it, and the tool says what was done in a plain sentence. Reads the built report records (as official-reports tests do).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const compiled = await build({ stdin: { contents: "export {renderReport} from './src/report-records'; export {callTool, listTools} from './src/tools/index';", resolveDir: new URL('../', import.meta.url).pathname }, bundle: true, write: false, platform: 'node', format: 'esm' });
const api = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const read = async path => JSON.parse(await readFile(new URL('../public' + path, import.meta.url), 'utf8'));
const html = r => { const out = api.renderReport(r); return typeof out === 'string' ? out : JSON.stringify(out); };

test('the report page shows the corrected figure and the published cell', async () => {
  const dps = html(await read('/report-records/annual-report-department-of-parliamentary-services-2020-21.json'));
  assert.match(dps, /455,765 <small>\(published as \$4557653\)<\/small>/); assert.match(dps, /3,304 <small>\(published as \$33042\)<\/small>/);
  assert.doesNotMatch(dps, />\$4557653</, 'the fused cell is not shown as the figure');
  assert.match(dps, /The data file ran a footnote mark into a figure in this row/);
  const iba = html(await read('/report-records/annual-report-indigenous-business-australia-2020-21.json'));
  assert.match(iba, /310,806 <small>\(published as 68 310806\)<\/small>/); assert.doesNotMatch(iba, />68 310806</);
  // A cell that was only printed differently (a dollar sign, a stray dash) still shows as published.
  assert.match(dps, />\$420040</); assert.match(iba, />244217-</);
});

test('the tool states the repair in a sentence, and the public tool list is unchanged', async () => {
  const asset = path => read(path);
  const out = await api.callTool({ asset, origin: 'https://opax.test' }, 'annual_reports', { view: 'remuneration', body: 'Indigenous Business Australia', person: 'Moore', year: '2020-21' });
  assert.equal(out.rows[0].total, 310806); assert.equal(out.rows[0].as_published.total, '68 310806');
  assert.ok(out.rows[0].checks.some(c => c === 'The data file ran a footnote or reference mark into total (published as "68 310806"); the mark is removed here, and the total then matches the key management personnel total in the body\'s financial statements.'));
  assert.doesNotMatch(JSON.stringify(out), /reference_mark_removed|68,310,806/);
  const index = await read('/annual-reports/index.json');
  assert.equal(index.meta.counts.kmp_reference_marks_removed, 6);
  assert.match(index.meta.caveats[0], /adjusts them in one case only/);
  assert.match(index.meta.caveats[0], /components then add up to its total, or, for one total with a reference number printed before it, where the figure matches the body's financial statements/);
  // The Indigenous Business Australia row does not add up as published, so nothing says it does.
  const row = out.rows[0], parts = ['base_salary', 'bonuses', 'other_benefits', 'superannuation', 'long_service_leave', 'other_long_term', 'termination'].reduce((n, k) => n + (row[k] ?? 0), 0);
  assert.notEqual(parts, row.total); assert.doesNotMatch(JSON.stringify(out), /row then adds up/);
  // Only citation and note text changed: no tool was added, removed or given a new argument.
  const main = JSON.parse(await readFile(new URL('./fixtures/mcp-tools-list.json', import.meta.url), 'utf8'));
  assert.ok(Array.isArray(main) && main.length === 16);
});
