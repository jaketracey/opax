// Ask can reach every corpus OPAX holds: for each one, the tool the research loop offers and a representative call
// that returns cited rows from the published files (or a stubbed knowledge box or table database), with no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import release from '../../data/promoted/act-invoices/release.json' with { type: 'json' };
import { resource, speeches } from './fixtures/ask-person.mjs';
import { actMetadata, actRow } from './act-invoices-fixture.mjs';
import { tableDatabase } from './table-d1-harness.mjs';

const compiled = await build({ stdin: { contents: "export {callTool, askToolSpecs, listTools, getTool, ToolInputError} from './src/tools/index'; export {chamberCovers} from './src/tools/corpus-records';", resolveDir: new URL('../', import.meta.url).pathname }, bundle: true, write: false, platform: 'node', format: 'esm' });
const api = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const savedFetch = globalThis.fetch;
globalThis.fetch = async () => { throw Error('Corpus reach tests must not make network requests'); };
test.after(() => { globalThis.fetch = savedFetch; });

const cache = new Map();
async function asset(path) {
  assert.match(path, /^\/[a-zA-Z0-9./_-]+\.json$/);
  assert.ok(!path.includes('..'));
  if (!cache.has(path)) cache.set(path, JSON.parse(await readFile(new URL('../public' + path, import.meta.url), 'utf8')));
  return cache.get(path);
}
const assets = { async fetch(req) { try { return Response.json(await asset(new URL(req.url).pathname)); } catch (e) { if (e.code === 'ENOENT') return new Response('missing', { status: 404 }); throw e; } } };
const env = { asset, ASSETS: assets, origin: 'https://opax.test' };
const offered = new Map(api.askToolSpecs.map(spec => [spec.name, spec]));
/** A call as Ask makes it: the tool is offered to the research loop, the arguments pass Ask's schema, and rows come back cited. */
async function reach(name, args, from = env) {
  assert.ok(offered.has(name), name + ' is offered to Ask');
  const registry = api.listTools().map(t => t.name).find(n => (api.getTool(n).askName ?? n) === name);
  const out = await api.callTool(from, registry, args, true);
  assert.equal(out.error, undefined, JSON.stringify(out).slice(0, 400));
  assert.ok(out.rows.length, name + ' ' + JSON.stringify(args) + ' returned no rows: ' + JSON.stringify(out.notes));
  assert.ok(out.citations.length, name + ' cites its rows');
  for (const c of out.citations) { assert.match(c.url, /^https?:\/\//); assert.ok(c.text.length > 10); }
  assert.ok(Buffer.byteLength(JSON.stringify(out)) <= 14000, name + ' stays inside the tool result limit');
  return out;
}
const text = out => out.citations.map(c => c.text).join('\n');

/** A knowledge box holding one record: the /find filter is kept for the test to read. */
function corpus({ kind = 'speech', state = 'federal', chamber = 'senate', speaker = 'David Shoebridge', body = 'The agency told the committee the new website cost more than planned and the rollout was reviewed.' } = {}) {
  const r = resource({ ...speeches[0], slug: kind === 'speech' ? 'speech-1' : 'press-pmt-website-2026', text: body, state, chamber, speaker, date: '2026-02-10' });
  r.usermetadata.classifications = r.usermetadata.classifications.filter(c => !['kind', 'chamber', 'state'].includes(c.labelset));
  r.usermetadata.classifications.push({ labelset: 'kind', label: kind }, { labelset: 'chamber', label: chamber }, { labelset: 'state', label: state });
  r.origin.url = 'https://www.aph.gov.au/fixture-record';
  const requests = [];
  return { requests, env: { ...env, kb: async (path, request) => { requests.push({ path, request }); return path === '/find' ? { resources: { ['a'.repeat(32)]: r } } : r; } } };
}

test('annual reports, Commonwealth: annual_reports reads the Transparency Portal tables', async () => {
  const years = (await asset('/annual-reports/index.json')).meta.counts.years, settled = years.at(-2);
  const out = await reach('annual_reports', { view: 'remuneration', body: 'CSIRO', year: settled });
  assert.match(text(out), /Commonwealth Scientific and Industrial Research Organisation/);
  await reach('annual_reports', { view: 'compare', metric: 'consultancy_spend', year: settled });
});

test('annual reports, state and territory: agency_reports is offered to Ask and reads every jurisdiction loaded', async () => {
  const index = await asset('/agency-reports/index.json');
  const held = Object.entries(index.meta.counts.by_jurisdiction).filter(([, c]) => c.facts > 0).map(([jur]) => jur);
  assert.deepEqual(held.filter(j => j !== 'Cth').sort(), ['ACT', 'NSW', 'NT', 'Qld', 'SA', 'Tas', 'Vic', 'WA'], 'every state and territory has figures');
  for (const jurisdiction of held) {
    const out = await reach('agency_reports', { view: 'facts', jurisdiction: jurisdiction === 'Cth' ? 'federal' : jurisdiction.toLowerCase(), limit: 3 });
    assert.ok(out.rows.every(r => r.jurisdiction === jurisdiction && r.page && r.quote), jurisdiction);
  }
  // The reports loaded in #549 are the ones answered from: a 2025-26 Victorian body by name, with the place in the name.
  const vago = await reach('agency_reports', { view: 'facts', agency: 'Victorian Auditor-General', group: 'pay' });
  assert.ok(vago.rows.every(r => /Auditor-General/.test(r.agency) && r.reporting_year === '2025-26'));
  // The head's pay and the same figure printed against a name on the same page are one row, with the name.
  const head = vago.rows.filter(r => ['head_remuneration', 'named_remuneration'].includes(r.metric));
  assert.equal(head.length, 1); assert.equal(head[0].metric, 'head_remuneration');
  // Asked for by either metric, the figure is there: the named row is dropped only beside its head twin.
  const facts = (await asset('/agency-reports/facts-vic.json')).facts.filter(f => /Auditor-General/.test(f.agency));
  for (const metric of ['head_remuneration', 'named_remuneration']) {
    const out = await reach('agency_reports', { view: 'facts', agency: 'Victorian Auditor-General', metric });
    assert.equal(out.rows.length, facts.filter(f => f.metric === metric).length, metric); assert.ok(out.rows.every(r => r.metric === metric && r.name), metric);
    const mcp = await api.callTool(env, 'agency_reports', { view: 'facts', agency: 'Victorian Auditor-General', metric });
    assert.equal(mcp.rows.length, out.rows.length, metric + ' through the public schema');
  }
  // Every named pay figure in every jurisdiction is still reachable by its metric.
  for (const [jurisdiction, code] of [['nsw', 'NSW'], ['vic', 'Vic'], ['qld', 'Qld'], ['wa', 'WA'], ['sa', 'SA'], ['tas', 'Tas'], ['act', 'ACT'], ['nt', 'NT']]) {
    const want = (await asset(`/agency-reports/facts-${jurisdiction}.json`)).facts.filter(f => f.metric === 'named_remuneration').length;
    const got = await api.callTool(env, 'agency_reports', { view: 'facts', jurisdiction, metric: 'named_remuneration', limit: 1 }, true);
    assert.equal(got.total, want, code);
  } assert.ok(head[0].name && vago.citations.some(c => c.text.includes(head[0].name) && c.text.includes(head[0].value_as_published)));
  for (const agency of ['Auditor-General Victoria', 'Victorian Department of Health', 'Bendigo Health', 'NSW Ombudsman', 'Ombudsman SA', 'Tasmanian Public Trustee'])
    await reach('agency_reports', { view: 'documents', agency });
});

// The model's first choice for any annual report question is annual_reports, so it reads the state and territory reports itself.
test('annual reports, state and territory: annual_reports reads every jurisdiction, by jurisdiction or by body name alone', async () => {
  const index = await asset('/agency-reports/index.json');
  for (const jurisdiction of ['nsw', 'vic', 'qld', 'wa', 'sa', 'tas', 'act', 'nt']) {
    const code = { nsw: 'NSW', vic: 'Vic', qld: 'Qld', wa: 'WA', sa: 'SA', tas: 'Tas', act: 'ACT', nt: 'NT' }[jurisdiction];
    const all = await reach('annual_reports', { view: 'profile', jurisdiction });
    assert.ok(all.rows.every(r => r.jurisdiction === code && r.page && r.quote), jurisdiction);
    // One agency of that jurisdiction, named without the jurisdiction argument, as a reader would ask.
    const agency = index.documents.find(d => d.jurisdiction === code && d.facts > 0).agency;
    const one = await reach('annual_reports', { view: 'profile', body: agency });
    assert.ok(one.rows.every(r => r.jurisdiction !== 'Cth' || index.documents.some(d => d.agency === agency && d.jurisdiction === 'Cth')), agency);
    assert.ok(one.rows.some(r => r.agency === agency), agency); assert.equal(one.source, 'agency_reports');
    assert.match(one.notes[0], /read from each agency's own annual report/);
  }
  // Each view asks for the matching figures: pay views get pay, a ranking of heads is ranked.
  const pay = await reach('annual_reports', { view: 'remuneration', body: 'Department of Health', jurisdiction: 'vic' });
  assert.ok(pay.rows.every(r => r.agency === 'Department of Health' && r.jurisdiction === 'Vic' && /remuneration|executive/.test(r.metric)));
  const heads = await reach('annual_reports', { view: 'agency_heads', jurisdiction: 'nsw' });
  assert.ok(heads.rows.every(r => r.metric === 'head_remuneration')); assert.match(heads.notes.join(' '), /Ranked highest first/);
  // A year with no report held answers from the year that is held, and says so.
  const year = await reach('annual_reports', { view: 'profile', body: 'Bendigo Health', year: '2023-24' });
  assert.ok(year.rows.every(r => r.reporting_year === '2025-26')); assert.match(year.notes.join(' '), /No 2023-24 report is held/);
  // A body that is not held is answered with the agencies that are held for its state.
  const none = await api.callTool(env, 'annual_reports', { view: 'profile', body: 'Queensland Health' }, true);
  assert.equal(none.rows.length, 0); assert.match(none.citations[0].text, /For Qld it holds reports from 3 agencies: .*Crime and Corruption Commission/);
  const wa = await api.callTool(env, 'annual_reports', { view: 'profile', body: 'Department of Education', jurisdiction: 'wa' }, true);
  const waAgencies = new Set(index.documents.filter(d => d.jurisdiction === 'WA').map(d => d.agency));
  assert.ok(waAgencies.size >= 8);
  assert.equal(wa.rows.length, 0);
  assert.ok(wa.citations[0].text.includes(`For WA it holds reports from ${waAgencies.size} agencies`));
  assert.match(wa.notes[0], /A Commonwealth body named Department of Education .* is not the WA body/);
  // A loose match on the words of a name says which body it found.
  const loose = await reach('annual_reports', { view: 'profile', body: 'NSW Treasury' });
  assert.match(loose.notes[0], /"NSW Treasury" matched New South Wales Treasury Corporation/);
  // Commonwealth bodies are unchanged, and the public schema has no jurisdiction argument.
  const cth = await reach('annual_reports', { view: 'profile', body: 'CSIRO' }); assert.equal(cth.source, undefined);
  await assert.rejects(() => api.callTool(env, 'annual_reports', { view: 'profile', jurisdiction: 'vic' }), e => e instanceof api.ToolInputError);
});

test('annual reports, state and territory: a metric can be ranked across agencies, bands by their lower bound', async () => {
  const out = await reach('agency_reports', { view: 'facts', jurisdiction: 'vic', metric: 'head_remuneration', rank: 'highest', limit: 5 });
  const floor = r => typeof r.value === 'number' ? r.value : Number(/\d[\d,]*/.exec(r.value_as_published)[0].replace(/,/g, ''));
  const values = out.rows.map(floor);
  assert.deepEqual(values, [...values].sort((a, b) => b - a));
  assert.ok(out.total > out.rows.length, 'the ranking covers more figures than the default page of rows');
  assert.match(out.notes.join(' '), /Ranked highest first/);
  // A ranked metric lists each agency once (a report can print the same measure twice).
  const fte = await api.callTool(env, 'agency_reports', { view: 'facts', jurisdiction: 'vic', metric: 'staff_fte', rank: 'highest', limit: 10 }, true);
  const printed = (await asset('/agency-reports/facts-vic.json')).facts.filter(f => f.metric === 'staff_fte');
  assert.ok(printed.length > new Set(printed.map(f => f.agency)).size, 'some agency prints staff FTE more than once');
  assert.equal(fte.total, new Set(printed.map(f => f.agency)).size); assert.equal(new Set(fte.rows.map(r => r.agency)).size, fte.rows.length);
  // The public MCP schema is unchanged: the ranking and the audit view are Ask arguments.
  await assert.rejects(() => api.callTool(env, 'agency_reports', { view: 'facts', jurisdiction: 'vic', rank: 'highest' }), e => e instanceof api.ToolInputError);
  await assert.rejects(() => api.callTool(env, 'agency_reports', { view: 'audits', query: 'hospital' }), e => e instanceof api.ToolInputError);
});

test('agency and audit reports: operational counts by agency, and Queensland Audit Office reports with recommendations', async () => {
  const ombudsman = await reach('agency_reports', { view: 'facts', agency: 'NSW Ombudsman', group: 'operations' });
  assert.ok(ombudsman.rows.some(r => r.metric === 'matters_received'));
  // A dated question ("in 2025-26") is answered without a period caveat: the figures say which reporting year they cover.
  assert.deepEqual([ombudsman.coverage.since, ombudsman.coverage.until], ['2025-07-01', '2026-06-30']);
  const list = await reach('agency_reports', { view: 'audits', query: 'prisons prisoners' });
  assert.ok(list.rows.every(r => /^qao-/.test(r.report_id) && /^https:\/\/www\.qao\.qld\.gov\.au\//.test(r.source_url)));
  const audits = (await asset('/audit/index.json')).records.filter(r => /prison/i.test([r.title, ...(r.sectors ?? []), ...(r.entities ?? [])].join(' ')));
  assert.equal(list.total, audits.length); assert.deepEqual(list.rows.map(r => r.report_id).sort(), audits.map(r => r.id).sort());
  assert.ok(list.rows.some(r => r.title === 'Rehabilitating and reintegrating prisoners') && list.rows.some(r => r.title === 'Management of privately operated prisons'));
  assert.ok(list.rows[0].tabled_date >= list.rows.at(-1).tabled_date, 'newest first');
  const withRecommendations = (await asset('/audit/reports-3.json')).records.find(r => r.recommendations.length && !r.licence.body_skipped);
  const detail = await reach('agency_reports', { view: 'audits', report_id: withRecommendations.id });
  assert.equal(detail.total, withRecommendations.recommendations.length);
  assert.ok(detail.rows[0].text.length > 20);
});

test('Senate estimates: chamber senate with venue committee searches the committee hearing records', async () => {
  const fixture = corpus({ chamber: 'senate_committee' });
  const out = await reach('corpus_records', { kind: 'speech', query: 'website', chamber: 'senate', venue: 'committee' }, fixture.env);
  assert.equal(out.rows[0].chamber, 'senate_committee');
  const filter = JSON.stringify(fixture.requests.find(r => r.path === '/find').request.filter_expression);
  assert.match(filter, /"label":"senate_committee"/); assert.match(filter, /"label":"joint_committee"/);
  assert.doesNotMatch(filter, /"labelset":"chamber","label":"senate"\}/, 'the Senate chamber label would exclude every hearing');
  assert.match(offered.get('corpus_records').description, /Senate estimates/);
  // A question that names the Senate keeps the hearing passages it finds: the research loop accepts a chamber's hearings for that chamber.
  assert.ok(api.chamberCovers('senate', 'senate') && api.chamberCovers('senate', 'senate_committee') && api.chamberCovers('senate', 'joint_committee'));
  assert.ok(api.chamberCovers('representatives', 'house_committee') && !api.chamberCovers('senate', 'house_committee') && !api.chamberCovers('senate', 'representatives') && !api.chamberCovers('nsw_lc', 'senate_committee'));
  // In Ask, a search for Senate estimates hearings with no venue reads the hearings. An estimate of something stays a chamber search,
  // and so does every search by another caller (the public MCP default is chamber speeches, as documented).
  const committeeOnly = /\{"or":\[\{"prop":"label","labelset":"chamber","label":"senate_committee"\}/, chamberOnly = /\{"not":\{"or":\[\{"prop":"label","labelset":"chamber","label":"senate_committee"\}/;
  const filterOf = async (args, ask = true) => { const f = corpus({ chamber: 'senate_committee' }); await api.callTool(f.env, 'corpus_records', { kind: 'speech', ...args }, ask); return JSON.stringify(f.requests[0].request.filter_expression); };
  for (const query of ['Senate estimates website', 'website at estimates', 'website estimates hearing', 'supplementary budget estimates website']) assert.match(await filterOf({ query }), committeeOnly, query);
  for (const query of ['cost estimates submarines', 'revised estimates of revenue', 'budget estimates for the program']) assert.match(await filterOf({ query }), chamberOnly, query);
  assert.match(await filterOf({ query: 'Senate estimates submarines', until: '2019-12-31' }), chamberOnly, 'no hearings are held before 2025');
  assert.match(await filterOf({ query: 'Senate estimates website' }, false), chamberOnly, 'other callers keep the chamber default');
  assert.match(await filterOf({ query: 'Senate estimates website', venue: 'chamber' }), chamberOnly, 'an explicit venue is kept');
  // venue all with a chamber searches that chamber and its hearings together.
  const both = corpus({ chamber: 'senate_committee' });
  await reach('corpus_records', { kind: 'speech', query: 'website', chamber: 'senate', venue: 'all' }, both.env);
  const all = JSON.stringify(both.requests.find(r => r.path === '/find').request.filter_expression);
  for (const label of ['senate', 'senate_committee', 'joint_committee']) assert.match(all, new RegExp(`"label":"${label}"`));
});

test('Hansard, federal: corpus_records returns a checked passage with its speaker and source', async () => {
  const out = await reach('corpus_records', { kind: 'speech', query: 'website', jurisdiction: 'federal' }, corpus().env);
  assert.equal(out.rows[0].speaker, 'David Shoebridge'); assert.equal(out.rows[0].chamber, 'senate');
  assert.match(out.rows[0].source_url, /^https:\/\/www\.aph\.gov\.au\//);
});

test('Hansard, state: corpus_records filters to a state parliament', async () => {
  const fixture = corpus({ state: 'nsw', chamber: 'nsw_lc' });
  const out = await reach('corpus_records', { kind: 'speech', query: 'website', jurisdiction: 'nsw' }, fixture.env);
  assert.equal(out.rows[0].jurisdiction, 'nsw');
  assert.match(JSON.stringify(fixture.requests[0].request.filter_expression), /"labelset":"state","label":"nsw"/);
});

test('bills, federal: find_records gives a bill its lifecycle and count_records counts introductions', async () => {
  const bill = (await asset('/bills/index.json')).bills.find(b => /^Help to Buy Bill/.test(b.title));
  const found = await reach('find_records', { query: bill.title, kind: 'bill' });
  assert.equal(found.rows[0].kind, 'bill'); assert.equal(found.rows[0].title, bill.title);
  const counted = await reach('count_records', { record_type: 'bills', year: 2024 });
  assert.ok(counted.rows[0].count > 50);
  // A year's bills on a subject: title words narrow the count and the list. A whole year's list stays inside one result
  // (a result over the limit ends the research run), and says how many of the titles it shows.
  const index = (await asset('/bills/index.json')).bills.filter(b => String(b.introduced).startsWith('2024') && /aged care/i.test(b.title));
  // Title words are whole words in an exact count: "care" is not "Medicare", "ban" is not "banking", "age" is not "aged".
  const bills = (await asset('/bills/index.json')).bills, wordsOf = b => new Set(`${b.title} ${b.short_title ?? ''}`.toLowerCase().split(/[^a-z0-9]+/));
  for (const word of ['ban', 'care', 'age']) {
    const whole = bills.filter(b => wordsOf(b).has(word)).length, within = bills.filter(b => `${b.title} ${b.short_title ?? ''}`.toLowerCase().includes(word)).length;
    assert.ok(whole > 0 && whole < within, word);
    const out = await reach('count_records', { record_type: 'bills', title: word });
    assert.equal(out.total, whole, word); assert.match(out.notes.join(' '), new RegExp(`the whole word "${word}"`));
  }
  assert.equal('title' in api.getTool('count_records').inputSchema.properties, false, 'title is an Ask argument');
  const titled = await reach('count_records', { record_type: 'bills', year: 2024, title: 'aged care', include_records: true });
  assert.equal(titled.total, index.length); assert.deepEqual(titled.records.map(r => r.title).sort(), index.map(b => b.title).sort());
  const whole = await reach('count_records', { record_type: 'bills', year: 2024, include_records: true });
  assert.ok(whole.records.length >= 20 && whole.records.length < whole.total);
  assert.match(whole.notes.join(' '), new RegExp(`Showing ${whole.records.length} of ${whole.total} matching bill titles`));
  await assert.rejects(() => api.callTool(env, 'count_records', { record_type: 'divisions', year: 2024, title: 'aged care' }, true), e => e instanceof api.ToolInputError);
  // Other callers keep the documented list of up to 50 titles and their own period wording.
  const listed = await api.callTool(env, 'count_records', { record_type: 'bills', since: '2024-01-01', until: '2024-12-31', include_records: true });
  assert.equal(listed.records.length, 50); assert.match(listed.notes.join(' '), /Showing 50 of 191/); assert.match(listed.citations[0].text, /from 2024-01-01 to 2024-12-31 inclusive/);
  await assert.rejects(() => api.callTool(env, 'count_records', { record_type: 'bills', title: 'aged care' }), e => e instanceof api.ToolInputError);
});

test('bills, state: legislation reads the ACT and Tasmanian bill registers', async () => {
  for (const jurisdiction of ['act', 'tas']) {
    const out = await reach('legislation', { kind: 'state_bill', jurisdiction, query: 'bill', limit: 3 });
    assert.ok(out.rows.every(r => r.kind === 'state_bill' && String(r.record_id).startsWith('au-' + jurisdiction + '-')));
    // A row opens to its record: the same bill by id, with its title.
    const detail = await reach('legislation', { kind: 'state_bill', record_id: out.rows[0].record_id });
    assert.equal(detail.rows[0].record_id, out.rows[0].record_id); assert.equal(detail.rows[0].title, out.rows[0].title);
  }
  const vad = await reach('legislation', { kind: 'state_bill', jurisdiction: 'act', query: 'voluntary assisted dying' });
  assert.match(vad.rows[0].title, /Voluntary Assisted Dying Bill 2023/); assert.equal(vad.rows[0].introduced_date, '2023-10-31');
  const stadium = await reach('legislation', { kind: 'state_bill', jurisdiction: 'tas', query: 'Macquarie Point' });
  // The newer amendment also matches. Check both titles against their stable IDs.
  const titles = new Map(stadium.rows.map(row => [row.record_id, row.title]));
  assert.match(titles.get('au-tas-2025-31'), /Macquarie Point Planning Permit Bill 2025/);
  assert.match(titles.get('au-tas-2026-58'), /Macquarie Point Development Corporation Amendment Bill 2026/);
});

test('divisions and votes: count_records counts a chamber year from the complete index', async () => {
  const out = await reach('count_records', { record_type: 'divisions', chamber: 'senate', year: 2024 });
  assert.ok(out.rows[0].count > 100);
  for (const name of ['division', 'member_divisions']) assert.ok(offered.has(name), name);
});

test('registers of interests: declared_interests lists a member\'s published entries', async () => {
  const out = await reach('declared_interests', { person: 'Anthony Albanese' });
  assert.ok(out.rows.every(r => r.name === 'Anthony Albanese' && r.category && r.jurisdiction === 'federal') && out.rows.some(r => /^https:\/\/static\.aph\.gov\.au\//.test(r.url)));
  assert.ok(out.total >= out.rows.length && new Set(out.rows.map(r => r.category)).size >= 2);
  assert.match(text(out), /Anthony Albanese declared \d+ memberships entries/);
  const one = await reach('declared_interests', { person: 'Anthony Albanese', category: 'memberships' });
  assert.ok(one.rows.length && one.rows.every(r => r.category === 'memberships'));
  const ministers = await reach('declared_interests', { category: 'shareholdings', ministers: true });
  assert.ok(new Set(ministers.rows.map(r => r.name)).size >= 3); assert.match(JSON.stringify(ministers.rows[0]), /"category":"shareholdings"/); assert.doesNotMatch(JSON.stringify(ministers.rows), /"category":"(?:gifts|travel|real_estate)"/);
});

test('members\' expenses: member_expenses gives a year\'s IPEA total', async () => {
  const out = await reach('member_expenses', { person: 'Bob Katter', year: 2024 });
  assert.match(text(out), /Bob Katter/); assert.match(text(out), /\$[\d,]{6,}/);
});

test('MP and office-holder pay: parliamentary_pay gives what an office is paid', async () => {
  const out = await reach('parliamentary_pay', { office: 'Prime Minister' });
  assert.ok(out.rows.some(r => r.office === 'Prime Minister' && r.salary > 400000));
  for (const name of ['paid_answer', 'annual_reports']) assert.ok(offered.has(name), name);
});

test('grants: grants gives a recipient\'s complete published total', async () => {
  const out = await reach('grants', { operation: 'totals', recipient: 'Australian Red Cross Society' });
  assert.equal(out.rows[0].recipient, 'Australian Red Cross Society'); assert.ok(out.rows[0].total_aud > 0);
});

test('contracts: contracts gives an agency\'s largest suppliers from AusTender', async () => {
  const out = await reach('contracts', { agency: 'Defence' });
  assert.ok(out.rows.every(r => r.supplier && r.total_aud > 0));
});

test('ACT invoices: contracts with jurisdiction act reads the Notifiable Invoices Register', async () => {
  // Synthetic suppliers only; the real manifest contributes snapshot coordinates.
  const metadata = { ...actMetadata, snapshot: release.snapshot, snapshot_sha256: release.snapshot_sha256, promotion: { reviewed_commit: release.review.reviewed_commit } };
  const rows = [1, 2, 3].map(n => ({ row: { ...actRow(n), snapshot: metadata.snapshot, snapshot_sha256: metadata.snapshot_sha256, amount: 30000 * n, payment_amount: String(30000 * n) } }));
  const local = await tableDatabase({ memorySQL: true, datasets: { 'act-invoices': rows }, metadata: { 'act-invoices': metadata } });
  try {
    const from = { ...env, TABLE_DB: local.db };
    const out = await reach('contracts', { jurisdiction: 'act', agency: 'Example Territory Agency', financial_year: '2026-27' }, from);
    assert.deepEqual(out.rows.map(r => r.amount_aud), [90000, 60000, 30000], 'largest first');
    assert.ok(out.rows.every(r => r.reporting_entity === 'Example Territory Agency' && r.supplier === 'Morgan Synthetic Trading'));
    assert.match(out.citations[0].text, /ACT Notifiable Invoices Register lists 3 paid invoices/);
    assert.match(out.notes.join(' '), /payments on invoices, not contract values/);
    assert.match(String(out.list), /\/register\/act-invoices$/);
    // An entity or year the register does not hold is answered with what it does hold, without a query.
    const none = await api.callTool(from, 'contracts', { jurisdiction: 'act', agency: 'Department of Nowhere' }, true);
    assert.equal(none.rows.length, 0); assert.match(none.notes.join(' '), /Example Territory Agency/);
    const year = await api.callTool(from, 'contracts', { jurisdiction: 'act', financial_year: '2001-02' }, true);
    assert.equal(year.rows.length, 0); assert.match(year.citations[0].text, /2026-27/);
    // A supplier name is record text only: no search by supplier, and the public MCP schema is unchanged.
    await assert.rejects(() => api.callTool(from, 'contracts', { jurisdiction: 'act', supplier: 'Morgan Synthetic Trading' }, true), e => e instanceof api.ToolInputError);
    await assert.rejects(() => api.callTool(from, 'contracts', { jurisdiction: 'act' }), e => e instanceof api.ToolInputError);
  } finally { await local.close(); }
});

test('donations and receipts: money_totals ranks a party\'s donors', async () => {
  const out = await reach('money_totals', { party: 'Nationals', group_by: 'donor' });
  assert.ok(out.rows.length >= 3);
  for (const name of ['party_receipts', 'ranked_money']) assert.ok(offered.has(name), name);
});

test('campaigners and third parties: entity_profile reads their AEC annual returns and ranks a year', async () => {
  const data = await asset('/graph/campaigners.json'), year = data.meta.latest_year;
  const top = data.entities.filter(e => e.kind === 'significant_third_party').map(e => [e.name, e.years.find(y => y[0] === year)?.[4] ?? 0]).sort((a, b) => b[1] - a[1])[0];
  const ranked = await reach('entity_profile', { kind: 'campaigner', group: 'significant_third_party', rank_by: 'electoral_expenditure', financial_year: year });
  assert.equal(ranked.rows[0].name, top[0]); assert.equal(ranked.rows[0].electoral_expenditure, top[1]);
  assert.ok(ranked.citations[1].text.startsWith(top[0] + ' (significant third party)'), 'each ranked fact leads with the body it is about'); assert.match(ranked.citations[1].text, /It ranks 1 of \d+ by electoral expenditure/);
  const one = await reach('entity_profile', { kind: 'campaigner', query: top[0] });
  assert.equal(one.rows[0].name, top[0]); assert.ok(one.rows[0].years.some(y => y.financial_year === year && y.electoral_expenditure === top[1]));
  await assert.rejects(() => api.callTool(env, 'entity_profile', { kind: 'campaigner', query: top[0] }), e => e instanceof api.ToolInputError);
});

test('government advertising: public_finances reads the published advertising tables', async () => {
  const out = await reach('public_finances', { dataset: 'advertising', query: 'campaign advertising', financial_year: '2024-25' });
  assert.ok(out.total >= out.rows.length);
  // Campaign-level costs: one campaign by name, or the year's largest campaigns by one cost category.
  const ranked = await reach('campaign_spend', { financial_year: '2018-19', limit: 5 });
  assert.deepEqual(ranked.rows.map(r => r.total_cents), [...ranked.rows.map(r => r.total_cents)].sort((a, b) => b - a));
  assert.ok(ranked.rows.every(r => r.category === 'Media advertising buy' && r.financial_year === '2018-19'));
  const one = await reach('campaign_spend', { campaign: ranked.rows[0].campaign, financial_year: '2018-19' });
  assert.ok(one.rows.some(r => r.total_cents === ranked.rows[0].total_cents));
  const federal = await api.callTool(env, 'campaign_spend', { jurisdiction: 'federal' }, true);
  assert.equal(federal.rows.length, 0); assert.match(federal.notes.join(' '), /held for the Victorian Government, 2017-18 and 2018-19/);
  await assert.rejects(() => api.callTool(env, 'campaign_spend', { financial_year: '2018-19' }), e => e instanceof api.ToolInputError);
});

test('public finances and tax expenditures: public_finances reads the budget aggregates and Treasury estimates', async () => {
  const tax = await reach('public_finances', { dataset: 'tax_expenditures', query: 'superannuation' });
  assert.ok(tax.rows[0].item_id);
  const budget = await reach('public_finances', { dataset: 'federal_budget', query: 'underlying cash balance' });
  assert.match(JSON.stringify(budget.rows[0]), /underlying/i);
  // "The largest tax expenditures": items ordered by value within the statement year, without the total rows.
  const data = await asset('/tax-expenditures/data.json');
  const largest = data.rows.filter(r => r.measure_year === data.statement && r.record_kind === 'item' && typeof r.value === 'number' && r.published !== false).sort((a, b) => b.value - a.value)[0];
  const ranked = await reach('public_finances', { dataset: 'tax_expenditures', rank: 'largest', limit: 5 });
  assert.deepEqual(ranked.rows.map(r => r.value), [...ranked.rows.map(r => r.value)].sort((a, b) => b - a));
  assert.ok(ranked.rows.every(r => r.measure_year === data.statement && r.record_kind === 'item'));
  assert.equal(ranked.rows[0].value, largest.value); assert.equal(ranked.rows[0].title, largest.title);
  assert.match(ranked.notes.join(' '), new RegExp('Ranked largest first by published value, in one unit, for tax expenditures in AUD in ' + data.statement));
  // One measure, one year, one unit: a budget ranking never sets net debt in millions against payments in billions.
  const budgetRank = await reach('public_finances', { dataset: 'federal_budget', rank: 'largest', limit: 8 });
  assert.equal(new Set(budgetRank.rows.map(r => r.metric)).size, 1); assert.equal(new Set(budgetRank.rows.map(r => r.fiscal_year)).size, 1);
  const dollars = r => r.value * (/billion/.test(r.unit) ? 1e9 : /million/.test(r.unit) ? 1e6 : 1);
  assert.deepEqual(budgetRank.rows.map(dollars), [...budgetRank.rows.map(dollars)].sort((a, b) => b - a), 'ordered in one unit');
  assert.ok(new Set(budgetRank.rows.map(r => r.unit)).size > 1, 'the rows really do mix AUD million and AUD billion');
  assert.match(budgetRank.notes.join(' '), /the latest year with actual figures\).*other measures matched/);
  const debt = await reach('public_finances', { dataset: 'federal_budget', rank: 'largest', query: 'net debt', limit: 4 });
  assert.ok(debt.rows.every(r => r.metric === 'net_debt')); assert.match(debt.notes.join(' '), /for net debt in AUD/);
  // Advertising: the published total rows are not ranked against their own parts.
  const ads = await reach('public_finances', { dataset: 'advertising', rank: 'largest', limit: 8 });
  assert.ok(ads.rows.every(r => !/total/i.test(r.record_kind))); assert.equal(new Set(ads.rows.map(r => r.record_kind)).size, 1); assert.equal(new Set(ads.rows.map(r => r.financial_year)).size, 1);
  // Gifts publish no values: the rows come back in published order, and the note says why.
  const gifts = await reach('public_finances', { dataset: 'vic_gifts', rank: 'largest', limit: 3 });
  assert.match(gifts.notes.join(' '), /None of the matching rows publishes a number to rank by/); assert.doesNotMatch(gifts.notes.join(' '), /No published row matches/);
  await assert.rejects(() => api.callTool(env, 'public_finances', { dataset: 'tax_expenditures', rank: 'largest' }), e => e instanceof api.ToolInputError);
});

test('integrity commission reports: integrity_reports gives findings in the commission\'s words', async () => {
  const out = await reach('integrity_reports', { view: 'findings', operation: 'Operation Keppel' });
  assert.match(JSON.stringify(out.rows), /Keppel/);
});

test('royal commissions: royal_commissions searches recommendations', async () => {
  const out = await reach('royal_commissions', { view: 'recommendations', commission: 'robodebt', words: 'automated' });
  assert.match(text(out), /automated/i);
});

test('electorates: electorates ranks seats on a Census indicator', async () => {
  const out = await reach('electorates', { indicator: 'median_income', operation: 'rank', order: 'desc', limit: 3 });
  assert.equal(out.rows.length, 3); assert.ok(out.rows[0].value >= out.rows[2].value && out.rows[0].unit === 'AUD/week');
});

test('descriptions route by what each tool holds: Commonwealth and state annual reports point to each other', () => {
  const annual = offered.get('annual_reports').description, agency = offered.get('agency_reports').description, finder = offered.get('find_records').description;
  assert.match(annual, /^Annual reports of Commonwealth, state and territory bodies/); assert.match(annual, /nsw, vic, qld, wa, sa, tas, act or nt/); assert.match(annual, /agency_reports/);
  assert.match(agency, /^State and territory agency annual reports/); assert.match(agency, /annual_reports/);
  for (const name of ['annual_reports', 'agency_reports', 'integrity_reports', 'royal_commissions', 'legislation', 'public_finances', 'entity_profile', 'access_registers', 'corpus_records']) assert.match(finder, new RegExp('\\b' + name + '\\b'), name);
  assert.match(offered.get('contracts').description, /ACT Government paid invoices/);
  assert.match(offered.get('entity_profile').description, /third parties/);
});
