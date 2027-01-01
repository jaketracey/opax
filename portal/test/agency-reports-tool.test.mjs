import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const built = await build({ stdin: { contents: "export {callTool, listTools, ToolInputError, TOOL_REGISTRY_VERSION} from './src/tools/index';", resolveDir: new URL('../', import.meta.url).pathname }, bundle: true, write: false, platform: 'node', format: 'esm' });
const api = await import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64'));
const savedFetch = globalThis.fetch;
globalThis.fetch = async () => { throw Error('Agency report tool tests must not make network requests'); };
test.after(() => { globalThis.fetch = savedFetch; });
const read = async path => JSON.parse(await readFile(new URL('../public' + path, import.meta.url), 'utf8'));
const cache = new Map();
async function asset(path) {
  assert.match(path, /^\/agency-reports\/[a-z0-9-]+\.json$/);
  if (!cache.has(path)) cache.set(path, await read(path));
  return cache.get(path);
}
const env = { asset, origin: 'https://opax.test' };
const index = await read('/agency-reports/index.json');
const factFiles = Object.fromEntries(await Promise.all(index.documents.filter(d => d.facts_file).map(d => d.facts_file).filter((v, i, a) => a.indexOf(v) === i).map(async f => [f, await read(f)])));
const allFacts = Object.values(factFiles).flatMap(f => f.facts);
const call = args => api.callTool(env, 'agency_reports', args);
function cited(out, requireRows = true) {
  assert.equal(out.error, undefined, JSON.stringify(out).slice(0, 500));
  if (requireRows) assert.ok(out.rows.length, JSON.stringify(out).slice(0, 500));
  assert.ok(out.citations.length);
  for (const c of out.citations) { assert.match(c.url, /^https:\/\//); assert.ok(c.text.length > 10); assert.doesNotMatch(c.text, /—/); }
  assert.ok(Buffer.byteLength(JSON.stringify(out)) <= 14000);
}
async function invalid(args) {
  let n = 0;
  await assert.rejects(() => api.callTool({ asset: async () => { n++; throw Error('No reads for invalid input'); } }, 'agency_reports', args), e => e instanceof api.ToolInputError && e.code === -32602);
  assert.equal(n, 0);
}

test('registry lists agency_reports under the bumped version', () => {
  assert.ok(Number(/^structured-tools-(\d+)-/.exec(api.TOOL_REGISTRY_VERSION)?.[1]) >= 15, api.TOOL_REGISTRY_VERSION);
  const tool = api.listTools().find(t => t.name === 'agency_reports');
  assert.ok(tool); assert.ok(tool.inputSchema.examples.length >= 3);
});

test('export shape: every figure has a page-anchored publisher link, a quote and a known metric', () => {
  assert.equal(index.meta.counts.documents, index.documents.length);
  assert.equal(index.meta.counts.facts, allFacts.length);
  const metrics = new Set(Object.keys(index.meta.metrics)), ids = new Set(index.documents.map(d => d.id));
  for (const f of allFacts) {
    assert.ok(metrics.has(f.metric), f.id); assert.ok(ids.has(f.report_id), f.id);
    assert.match(f.source_url, /^https:\/\/.+#page=\d+$/); assert.ok(f.quote && f.quote.length <= 320, f.id);
    assert.ok(f.quote.includes(String(f.value_as_published).trim().split(/\s+/)[0]) || f.value === null, f.id);
  }
  assert.equal(new Set(allFacts.map(f => f.id)).size, allFacts.length);
  for (const d of index.documents) {
    assert.match(d.source_url, /^https:\/\//);
    assert.equal(d.facts, allFacts.filter(f => f.report_id === d.id).length, d.id);
    assert.ok(['current', 'current_corrected', 'prior_edition', 'archived', 'statutory_companion', 'statutory_return', 'as_tabled'].includes(d.edition), d.id);
    if (d.edition === 'as_tabled') {
      assert.equal(d.status, 'catalogue_only');
      assert.equal(d.facts, 0);
      assert.equal(d.pages, undefined);
      assert.equal(d.sha256, undefined);
    }
    if (['prior_edition', 'archived'].includes(d.edition)) assert.ok(d.edition_note, d.id);
    if (d.companion_of) assert.ok(ids.has(d.companion_of), d.id);
  }
});

test('SA Parliament listings carry tabling evidence and never imply extracted figures', async () => {
  const args = { agency: 'Eyre and Far North Local Health Network', year: '2025-26', jurisdiction: 'SA' };
  const found = await call({ ...args, view: 'documents' });
  cited(found);
  assert.equal(found.rows[0].status, 'catalogue_only');
  assert.equal(found.rows[0].tabled.subtitle, 'Eyre and Far North');
  assert.match(found.citations[1].text, /catalogue entry/);
  assert.doesNotMatch(found.citations[1].text, /undefined pages/);
  const figures = await call({ ...args, view: 'facts' });
  assert.equal(figures.rows.length, 0);
  assert.match(figures.notes.join(' '), /tabling only/);
});

test('Transparency Portal bodies carry operational figures only; integrity PDFs link to their integrity record', () => {
  const portal = new Set(index.documents.filter(d => d.portal_body_id).map(d => d.id));
  assert.ok(portal.size >= 3);
  const banned = new Set(['head_remuneration', 'named_remuneration', 'executive_band', 'executive_count', 'executive_remuneration_total', 'executive_average_remuneration', 'staff_fte', 'staff_headcount', 'total_expenses', 'total_income', 'employee_expenses', 'net_result', 'consultancy_total', 'consultancy']);
  for (const f of allFacts) if (portal.has(f.report_id)) assert.ok(!banned.has(f.metric), f.id);
  const linked = index.documents.filter(d => d.integrity_record);
  assert.ok(linked.length >= 3);
  for (const d of linked) assert.match(d.integrity_record.record_id, /^[a-z]+-[a-z0-9-]+$/);
});

test('facts for a named agency lead with pay and cite the PDF page', async () => {
  const out = await call({ view: 'facts', agency: 'Department of Premier and Cabinet', group: 'pay' });
  cited(out);
  assert.ok(out.rows.every(r => r.agency === 'Department of Premier and Cabinet'));
  assert.equal(out.rows[0].metric, 'head_remuneration');
  assert.match(out.citations[1].url, /#page=\d+$/);
  assert.match(out.citations[1].text, /page \d+, prints/);
});

test('an acronym with a jurisdiction prefix finds the agency', async () => {
  const out = await call({ view: 'documents', agency: 'NSW ICAC' });
  cited(out);
  assert.ok(out.rows.every(r => r.jurisdiction === 'NSW' && /Independent Commission Against Corruption/.test(r.agency)));
  const lecc = await call({ view: 'facts', agency: 'LECC', metric: 'head_remuneration' });
  cited(lecc);
  assert.ok(lecc.rows.every(r => r.agency === 'Law Enforcement Conduct Commission'));
});

test('a metric across a jurisdiction, and the no-match path names coverage', async () => {
  const out = await call({ view: 'facts', jurisdiction: 'vic', metric: 'staff_fte', limit: 10 });
  cited(out);
  assert.ok(out.rows.every(r => r.metric === 'staff_fte' && r.jurisdiction === 'Vic'));
  const none = await call({ view: 'facts', agency: 'Department of Silly Walks' });
  assert.deepEqual(none.rows, []); assert.match(none.notes.join(' '), /does not mean/);
});

test('ACT statements distinguish actual expenditure from budget and identify each annexed entity', async () => {
  const spend = await call({ view: 'facts', report_id: 'act-digital-canberra-2025-26-annual-report', metric: 'total_expenses' });
  cited(spend);
  const [row] = spend.rows;
  assert.deepEqual([row.column, row.value, row.unit, row.page], ['Actual', 401.2, 'millions_of_dollars', 96]);
  const results = await call({ view: 'facts', report_id: 'act-chief-minister-treasury-and-economic-development-directorate-2025-26-annual-report-volume-2-2', metric: 'net_result' });
  cited(results);
  assert.equal(new Set(results.rows.map(r => r.purpose)).size, 6);
  for (const r of results.rows) {
    assert.ok(results.citations.some(c => c.url === r.source_url && c.text.includes(r.purpose)));
  }
});

test('scanned Victorian statutory returns preserve the distinction between a printed zero and NIL', async () => {
  for (const [agency, paper, printed, numeric] of [
    ['victorian-fisheries-authority', '10508', '0', 0],
    ['game-management-authority', '10505', 'NIL', null],
  ]) {
    const out = await call({ view: 'facts', report_id: `vic-${agency}-2025-26-tabled-paper-${paper}` });
    cited(out);
    const row = out.rows.find(r => r.column === '(a)');
    assert.deepEqual([row.value_as_published, row.value, row.extraction.check], [printed, numeric, 'page_image_checked']);
  }
});

test('VCCMHW opens on the latest annual report and links its workforce figures to the PDF', async () => {
  const docs = await call({ view: 'documents', agency: 'VCCMHW', limit: 1 });
  cited(docs);
  const [current] = docs.rows;
  assert.equal(current.reporting_year, '2025-26');
  assert.equal(current.edition, 'current');
  assert.match(current.source_url, /tabled-paper-10819\//);
  const facts = await call({ view: 'facts', agency: 'VCCMHW', query: 'workforce development events' });
  cited(facts);
  assert.ok(facts.rows.some(f => f.report_id === current.report_id && f.value === 44 && f.source_url === current.source_url + '#page=67'));
  const prior = await call({ view: 'documents', agency: 'VCCMHW', year: '2024-25' });
  assert.equal(prior.rows[0].edition, 'archived');
  const related = await call({ view: 'documents', agency: 'VCCMHW', year: '2025-26' });
  assert.equal(related.rows[0].report_id, current.report_id);
  assert.equal(related.rows[0].matched_related_body, undefined);
  assert.equal(related.rows[1].agency, 'Department of Health');
  assert.equal(related.rows[1].matched_related_body, 'VCCMHW');
  const full = await call({ view: 'documents', agency: current.agency, year: '2025-26' });
  assert.deepEqual(full.rows.map(d => d.report_id), related.rows.map(d => d.report_id));
  const own = await call({ view: 'facts', agency: 'VCCMHW', year: '2025-26', metric: 'total_expenses' });
  assert.equal(own.total, 0, 'departmental expenses are not the Centre’s own expenses');
});

test('related body names discover documents while figures stay with their publishers', async () => {
  const args = { view: 'documents', agency: 'Gellung Warl', year: '2025-26' };
  const docs = await call(args);
  cited(docs);
  assert.deepEqual(docs.rows.map(d => d.agency).sort(), ["First Peoples' Assembly of Victoria", 'Minister for First Peoples', 'Self-Determination Fund']);
  assert.ok(docs.rows.every(d => d.matched_related_body === 'Gellung Warl' && d.jurisdiction === 'Vic'));
  assert.ok(docs.citations.slice(1).every(c => c.text.includes('Gellung Warl')));
  const vic = await call({ ...args, agency: 'Vic Gellung Warl' });
  assert.deepEqual(vic.rows, docs.rows);
  for (const filter of [{ jurisdiction: 'NSW' }, { year: '2024-25' }, { agency: 'Warl' }]) {
    assert.equal((await call({ ...args, ...filter })).total, 0);
  }
  const empty = await call({ ...args, view: 'facts' });
  assert.equal(empty.total, 0);
  assert.match(empty.notes.join(' '), /view=documents.*report_id/);
  // Every word also occurs in a longer issuer name. Keep that fuzzy
  // fallback from attributing issuer figures to the shorter related name.
  const shorter = { agency: 'Building & Construction Training Fund Authority', jurisdiction: 'ACT' };
  const authority = await call({ ...shorter, view: 'documents' });
  assert.equal(authority.rows[0].matched_related_body, shorter.agency);
  assert.equal((await call({ ...shorter, view: 'facts' })).total, 0);
  assert.ok((await call(authority.rows[0].follow_up)).total > 0);
  const fund = docs.rows.find(d => d.agency === 'Self-Determination Fund');
  const payments = await call({ ...fund.follow_up, metric: 'funding_distributed' });
  cited(payments);
  assert.equal(payments.total, 18);
  assert.ok(payments.rows.every(f => f.agency === fund.agency && f.source_url === fund.source_url + '#page=9'));
});

test('the Aboriginal Areas Protection Authority workforce figure retains the conflicting financial note', async () => {
  const out = await call({ view: 'facts', report_id: 'nt-aboriginal-areas-protection-authority-2025-26-annual-report', metric: 'staff_fte' });
  cited(out);
  assert.equal(out.total, 1);
  const [row] = out.rows;
  assert.equal(row.value, 39.02);
  assert.match(row.source_url, /#page=47$/);
  assert.match(row.note, /pages 47 and 49.*Note 7.*page 73.*37\.29 FTE/);
});

test('editions and companions are labelled', async () => {
  const docs = await call({ view: 'documents', agency: 'Independent Broad-based Anti-corruption Commission' });
  cited(docs);
  const annual = docs.rows.find(r => r.reporting_year === '2025-26' && r.kind === 'annual report');
  assert.equal(annual.edition, 'current');
  assert.equal(docs.rows[0].report_id, annual.report_id);
  const previous = docs.rows.find(r => r.reporting_year === '2024-25');
  assert.equal(previous.edition, 'archived');
  assert.ok(previous.integrity_follow_up);
  const sa = await call({ view: 'documents', jurisdiction: 'SA', agency: 'Independent Commission Against Corruption' });
  assert.ok(sa.rows.some(r => r.companion_of)); assert.ok(sa.rows.some(r => r.companions));
});

test('figures read from a scan say so: OCR provenance on the row, the citation and the notes', async () => {
  const nt = await call({ view: 'documents', jurisdiction: 'NT', agency: 'Integrity NT' });
  cited(nt);
  assert.equal(nt.rows[0].status, 'read'); assert.equal(nt.rows[0].text_source, 'ocr');
  assert.match(nt.citations[1].text, /on-device OCR/);
  const facts = await call({ view: 'facts', jurisdiction: 'NT', agency: 'Integrity NT', metric: 'investigations_commenced' });
  cited(facts);
  assert.equal(facts.rows[0].extraction.method, 'ocr');
  assert.match(facts.citations[1].text, /scanned page, read by on-device OCR/);
  assert.match(facts.notes.join(' '), /from a scan/);
  const ai = await call({ view: 'facts', agency: 'NSW ICAC', query: 'assumed identity' });
  cited(ai);
  assert.ok(ai.rows.every(r => r.extraction && r.value === null));
});

test('coverage lists every jurisdiction held', async () => {
  const out = await call({ view: 'coverage' });
  cited(out);
  assert.deepEqual(out.rows.map(r => r.jurisdiction), Object.keys(index.meta.counts.by_jurisdiction));
  const vic = out.rows.find(r => r.jurisdiction === 'Vic');
  assert.equal(vic.agencies, index.meta.counts.by_jurisdiction.Vic.agencies);
  assert.equal(vic.agencies_list_truncated, true);
  assert.ok(vic.agencies_list.length <= 10);
  assert.match(vic.full_record_url, /\/agency-reports\/index\.json$/);
});

test('consultancy rows keep the consultant and the figure as published', async () => {
  const out = await call({ view: 'facts', agency: 'Department of Energy, Environment and Climate Action', metric: 'consultancy', limit: 3 });
  cited(out);
  for (const r of out.rows) { assert.ok(r.counterparty); assert.ok(r.value_as_published); }
  assert.ok(out.total >= 100);
});

test('funding payments can be found by recipient, with the amount and physical PDF page', async () => {
  const out = await call({ view: 'facts', agency: 'Self-Determination Fund', metric: 'funding_distributed', query: 'Taungurung' });
  cited(out);
  assert.equal(out.total, 1);
  assert.equal(out.rows[0].counterparty, 'Taungurung Land and Waters Council Aboriginal Corporation');
  assert.equal(out.rows[0].value, 300000);
  assert.match(out.citations[1].url, /#page=9$/);
});

test('calendar-year reports are filterable', async () => {
  const out = await call({ view: 'documents', agency: 'State First Nations Voice', jurisdiction: 'SA', year: '2025' });
  cited(out);
  assert.equal(out.total, 1);
  assert.equal(out.rows[0].reporting_year, '2025');
  assert.equal(out.rows[0].edition, 'current');
});

test('invalid input is refused before any read', async () => {
  await invalid({ view: 'documents', metric: 'staff_fte' });
  await invalid({ view: 'facts', metric: 'salary' });
  await invalid({ view: 'facts', year: '2025-2026' });
  await invalid({ view: 'nope' });
});

test('funding extract preserves reported units, pages and distinct approval, expense and cash rows', async () => {
  const {facts, metrics} = await read('/agency-reports/funding.json');
  assert.deepEqual(facts.map(f => f.id).sort(), allFacts.filter(f => f.metric in metrics).map(f => f.id).sort());
  for (const { jurisdiction, ...row } of facts) {
    assert.ok(jurisdiction);
    assert.deepEqual(row, allFacts.find(f => f.id === row.id));
  }
  for (const [metric, query, expected] of [['funding_approved', 'Deakin', 'Healthway'], ['funding_received', 'Lotterywest', 'Screenwest'],
    ['grant_expenditure', 'Screenwest', 'Lotterywest'], ['funding_approved_total', '', 'Self-Determination Fund']]) {
    const out = await call({ view: 'facts', metric, ...(query && {query}) });
    cited(out);
    assert.ok(out.rows.some(r => r.metric === metric && r.agency.includes(expected) && r.note));
  }
  const fund = facts.filter(r => r.report_id === 'vic-self-determination-fund-2024-25-annual-report');
  assert.equal(fund.filter(r => r.metric === 'grant_expenditure' && r.counterparty).length, 25);
  for (const [metric, page] of [['funding_approved_total', 29], ['grant_expenditure', 51], ['funding_distributed_total', 45]]) {
    assert.ok(fund.some(r => r.metric === metric && r.page === page && !r.counterparty));
  }
});

test('a single result opens the agency document or its exact figure without replacing publisher evidence', async () => {
  const report_id = 'vic-department-of-health-2025-26-annual-report';
  const url = env.origin + '/report/agency-report-' + report_id;
  const docs = await call({ view: 'documents', report_id });
  assert.equal(docs.opax_url, url);
  const query = { view: 'facts', report_id, query: 'Victorian Collaborative Centre' };
  const out = await call(query);
  assert.equal(out.rows.length, 1);
  assert.equal(out.rows[0].agency, 'Department of Health');
  assert.equal(out.rows[0].fact_id, report_id + '#65');
  assert.equal(out.opax_url, url + '#figure-65');
  assert.equal(out.citations[1].url, docs.rows[0].source_url + '#page=53');
  assert.equal((await api.callTool(env, 'agency_reports', query, true)).opax_url, out.opax_url);
  const several = await call({ view: 'facts', report_id });
  assert.equal(several.opax_url, env.origin + '/official-reports/agency-reports');
});
