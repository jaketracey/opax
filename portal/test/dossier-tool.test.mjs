// The Ask dossier: one call that reads several registers through their own tools. Offline: every sub-tool is a stub.
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const root = new URL('../', import.meta.url).pathname;
// Each sub-tool module the briefs import is replaced by a stub that answers from globalThis.__sub.
const STUBS = ['pay', 'member-expenses', 'interests', 'member-divisions', 'sponsored-bills', 'corpus-records', 'money-totals', 'grants', 'access-registers',
  'annual-reports', 'agency-reports', 'contracts', 'integrity-reports', 'entity-profile', 'speech-data'];
const stubSubTools = { name: 'stub-sub-tools', setup(b) {
  b.onResolve({ filter: /^\.\/[a-z-]+$/ }, args => /\/src\/tools\/(?:person|agency|org)-brief\.ts$/.test(args.importer) && STUBS.includes(args.path.slice(2)) ? { path: args.path.slice(2), namespace: 'stub' } : null);
  b.onLoad({ filter: /.*/, namespace: 'stub' }, args => ({ loader: 'js', contents: `
    const call = (args, env) => globalThis.__sub(${JSON.stringify(args.path)}, args, env);
    export const tool = { handler: (env, args) => call(args, env) };
    export const findPeople = (deps, input) => call(input, deps);
    export const findAgency = (env, phrase) => call({ find_agency: phrase }, env);` }));
} };
const built = await build({ stdin: { contents: "export {tool} from './src/tools/dossier';export {brief,BRIEF_BYTES,BRIEF_NOTE} from './src/tools/brief-common';", resolveDir: root, loader: 'ts' }, bundle: true, write: false, platform: 'node', format: 'esm', logLevel: 'silent', plugins: [stubSubTools] });
const api = await import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64'));
const registry = await build({ stdin: { contents: "export {askToolSpecs,parseToolArgs,getAskTool,listTools,tools} from './src/tools/index';export {MCP_DIRECT,MCP_TEXT} from './src/tools/mcp-listing';", resolveDir: root, loader: 'ts' }, bundle: true, write: false, platform: 'node', format: 'esm', logLevel: 'silent' });
const reg = await import('data:text/javascript;base64,' + Buffer.from(registry.outputFiles[0].text).toString('base64'));

const savedFetch = globalThis.fetch;
globalThis.fetch = async () => { throw Error('Dossier tests must not make network requests'); };
test.after(() => { globalThis.fetch = savedFetch; delete globalThis.__sub; });

const O = 'https://opax.test';
const env = { origin: O, asset: async path => path === '/gov-advertising/data.json' ? { rows: [
  { campaign: 'Road safety', entity: 'Example Transport Agency', financial_year: '2024-25', record_kind: 'campaign cost', category: 'Media advertising buy', total_cents: 150000000, unit: 'AUD', basis: '$ (excluding GST)', source_url: 'https://gov.example/advertising-2024-25' },
  { campaign: 'Another body', entity: 'Other Agency', financial_year: '2024-25', record_kind: 'campaign cost', category: 'Media advertising buy', total_cents: 990000000, unit: 'AUD', basis: '$', source_url: 'https://gov.example/other' },
] } : null };
const none = { rows: [], citations: [], notes: [] };
const one = (text, url, row = {}, extra = {}) => ({ rows: [row], citations: [{ kind: 'record', text, url }], notes: [], ...extra });
/** Install sub-tool answers by module name; a function gets the arguments. Returns the calls made. */
function subs(answers) {
  const calls = [];
  globalThis.__sub = async (name, args, e) => { calls.push({ name, args }); const a = answers[name]; return typeof a === 'function' ? a(args, e) : a ?? none; };
  return calls;
}
const person = { tool: 'find_people', ok: true, cite: [], notes: [], data: { match_status: 'matched', people: [{ name: 'Alex Member', party: 'Example Party', states: ['federal'], chambers: ['representatives'], years: [2010, 2026], current: true, speeches_indexed: 1234,
  representation: [{ jurisdiction: 'federal', chamber: 'representatives', electorate: 'Exampleton', state: 'NSW' }] }], candidates: [] } };
const personAnswers = {
  'speech-data': person,
  pay: one('Alex Member (Example Party): $250,000 a year as Minister for Examples, as at 2026-12-04', O + '/subject/person/alex-member#person-pay', { name: 'Alex Member', salary: 250000 }, { notes: ['Salary entitlements set by the Remuneration Tribunal, not payslips.'] }),
  'member-expenses': one('Alex Member: $400,000 in IPEA-reported parliamentary expenses for calendar year 2025.', O + '/subject/person/alex-member#person-expenses', { amount_aud: 400000 }),
  interests: { rows: [{ category: 'gifts', url: 'https://aph.example/register/1' }], total: 12, citations: [{ kind: 'record', text: 'Alex Member declared 1 gifts entries: two tickets.', url: 'https://aph.example/register/1' }], notes: [] },
  'member-divisions': { rows: [{ title: 'BILLS - Example Bill 2026; Second Reading', url: O + '/doc/division-1', source_url: 'https://hansard.example/1' }, { title: 'BILLS - Example Bill 2026; Second Reading', url: O + '/doc/division-2', source_url: 'https://hansard.example/2' }, { title: 'MOTIONS - Example', url: O + '/doc/division-3', source_url: 'https://hansard.example/3' }],
    citations: [{ kind: 'record', text: 'Alex Member voted aye in BILLS - Example Bill 2026; Second Reading (division 1).', url: 'https://hansard.example/1' }, { kind: 'record', text: 'Alex Member voted aye in BILLS - Example Bill 2026; Second Reading (division 2).', url: 'https://hansard.example/2' }, { kind: 'record', text: 'Alex Member voted no in MOTIONS - Example (division 3).', url: 'https://hansard.example/3' }], notes: [] },
  'sponsored-bills': { rows: [{ url: O + '/bill/au-federal-r1', source_url: 'https://aph.example/bill/r1' }], citations: [{ kind: 'count', text: 'Alex Member: 1 attributable sponsored federal bills.', url: O + '/bills/index.json', value: 1 }, { kind: 'record', text: 'Alex Member is the recorded sponsor of Example Bill 2026.', url: 'https://aph.example/bill/r1' }], notes: [] },
  'corpus-records': a => a.venue === 'committee' ? none : { rows: [{ record_id: 'speech-1', speaker: 'Alex Member', date: '2026-11-20', title: 'Example Bill 2026', excerpt: 'I rise to speak on the example bill.', url: O + '/doc/speech-1' }], citations: [], notes: [] },
  'access-registers': none,
  'money-totals': a => one(`Example Donor Pty Ltd: $1,000,000 in federal disclosed donations to ${a.party}.`, O + '/money?party=example', { donor: 'Example Donor Pty Ltd' }),
  grants: a => one(`Example Shire Council: $2,000,000 grant "Pool upgrade" (${a.electorate}).`, O + '/money/grants/federal/recipient/abn%3A1', { recipient: 'Example Shire Council' }),
};
const run = (subject, kind, e = env) => api.tool.handler(e, { subject, kind });
const source = (out, name) => out.rows.find(r => r.source.startsWith(name));

test('a person brief lays each register out by source, with an OPAX link and a source link beside every record', async () => {
  const calls = subs(personAnswers), out = await run('alex member', 'person');
  assert.deepEqual(out.rows.map(r => r.source), ['Pay and offices held', 'Parliamentary expenses, ' + (new Date().getUTCFullYear() - 1), 'Sponsored bills', 'Declared interests', 'Recent votes in divisions', 'Speeches in parliament',
    'Largest disclosed donors to their party (Example Party)', 'Largest federal grants recorded in their electorate (Exampleton)']);
  for (const row of out.rows) for (const record of row.records) assert.ok(record.opax_url.startsWith(O + '/') && record.label, JSON.stringify(row));
  // A source link comes from the citation where it is external, else from the record's own row.
  assert.equal(source(out, 'Declared interests').records[0].source_url, 'https://aph.example/register/1');
  assert.equal(source(out, 'Recent votes').records[0].opax_url, O + '/doc/division-1');
  assert.deepEqual(source(out, 'Sponsored bills').records.map(r => r.opax_url), [O + '/bills', O + '/bill/au-federal-r1']);
  assert.equal(source(out, 'Declared interests').total, 12);
  // The follow-up names the existing tool and the resolved roster name.
  assert.deepEqual(source(out, 'Pay').more, { tool: 'parliamentary_pay', arguments: { person: 'Alex Member' } });
  assert.equal(out.person, 'Alex Member');
  assert.equal(out.opax_url, O + '/subject/person/Alex%20Member');
  // Every sub-read used the roster name, and nothing was read for the name as typed.
  assert.ok(calls.filter(c => c.name !== 'speech-data').every(c => [c.args.person, c.args.speaker, c.args.minister, c.args.party, c.args.electorate].some(v => ['Alex Member', 'Example Party', 'Exampleton'].includes(v))), JSON.stringify(calls));
});

test('every record is a citable fact; one debate does not fill the votes; the subject leads', async () => {
  subs(personAnswers);
  const out = await run('Alex Member', 'person'), texts = out.citations.map(c => c.text);
  assert.match(texts[0], /^Alex Member: Example Party, House of Representatives, Exampleton, sitting member; 1,234 speeches indexed, 2010 to 2026\.$/);
  assert.equal(out.citations.length, 1 + out.rows.reduce((n, r) => n + r.records.length, 0));
  assert.ok(out.citations.every(c => c.kind === 'record' && /^https:\/\//.test(c.url)));
  assert.equal(texts.filter(t => /voted/.test(t)).length, 2, 'one vote per distinct division title');
  assert.ok(texts.some(t => t === 'Alex Member, 2026-11-20, Example Bill 2026: “I rise to speak on the example bill.”'));
  assert.equal(out.citations.find(c => /250,000/.test(c.text)).url, O + '/subject/person/alex-member#person-pay');
});

test('money for a party or a seat is labelled as the party\'s or the seat\'s, and the brief says an association does not prove influence', async () => {
  subs(personAnswers);
  const out = await run('Alex Member', 'person');
  assert.ok(out.citations.some(c => c.text === 'Example Donor Pty Ltd: $1,000,000 in federal disclosed donations to Example Party. (a receipt of the party, not of Alex Member)'));
  assert.ok(out.citations.some(c => c.text === 'Example Shire Council: $2,000,000 grant "Pool upgrade" (Exampleton). (a grant recorded in the electorate of Exampleton, not a payment to Alex Member)'));
  assert.equal(out.notes[0], api.BRIEF_NOTE);
  assert.match(api.BRIEF_NOTE, /An association does not prove influence\./);
  assert.ok(out.notes.includes('Salary entitlements set by the Remuneration Tribunal, not payslips.'), 'a register keeps its own caveat');
});

test('the sub-reads start together; a register that fails or holds nothing is named, and the rest still answer', async () => {
  let started = 0, release;
  const gate = new Promise(resolve => { release = resolve; });
  const wait = answer => async () => { started++; await gate; return answer; };
  subs({ ...personAnswers, pay: wait(personAnswers.pay), 'member-expenses': wait({ rows: [], citations: [], notes: [], error: 'IPEA parliamentary expense records are unavailable.' }),
    interests: wait(none), 'member-divisions': async () => { started++; await gate; throw Error('division index unavailable'); }, 'sponsored-bills': wait(personAnswers['sponsored-bills']) });
  const pending = run('Alex Member', 'person');
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(started, 5, 'all five gated reads are in flight before any returns');
  release();
  const out = await pending;
  assert.ok(source(out, 'Pay') && source(out, 'Sponsored bills'));
  assert.deepEqual(out.unavailable, ['Parliamentary expenses, ' + (new Date().getUTCFullYear() - 1), 'Recent votes in divisions']);
  assert.deepEqual(out.no_records, ['Declared interests', 'Committee and estimates hearings', 'Ministerial diary meetings']);
  assert.equal(out.error, undefined);
});

test('a slow register is left behind after its time limit', async () => {
  const section = (name, run) => ({ source: name, tool: 'example', run });
  const t0 = Date.now();
  const out = await api.brief(env, { kind: 'body', subject: 'Example', opax_url: O + '/x', ms: 40, sections: [
    section('Fast', async () => one('Example: a record.', O + '/a')),
    section('Slow', () => new Promise(resolve => setTimeout(() => resolve(one('Example: late.', O + '/b')), 400))),
  ] });
  assert.ok(Date.now() - t0 < 300);
  assert.deepEqual([out.rows.map(r => r.source), out.unavailable], [['Fast'], ['Slow']]);
});

test('the question\'s own cancellation ends the brief', async () => {
  subs(personAnswers);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(api.brief({ ...env, signal: controller.signal }, { kind: 'body', subject: 'Example', opax_url: O + '/x', sections: [{ source: 'A', tool: 'example', run: async e => { e.signal.throwIfAborted(); return none; } }] }));
});

test('a miss is not a record: a tool\'s "nothing matches" line never becomes a fact', async () => {
  const out = await api.brief(env, { kind: 'body', subject: 'Example', opax_url: O + '/x', sections: [
    { source: 'Integrity', tool: 'integrity_reports', run: async () => ({ rows: [], citations: [{ kind: 'record', text: 'OPAX holds reports from 262 agencies; none matches "Example".', url: O + '/y' }], notes: [] }) },
    { source: 'Pay', tool: 'parliamentary_pay', run: async () => ({ rows: [{ held: false }], citations: [{ kind: 'record', text: 'OPAX does not hold this pay.', url: 'https://remtribunal.example/' }], notes: [] }) },
  ] });
  assert.deepEqual([out.rows, out.citations, out.no_records], [[], [], ['Integrity', 'Pay']]);
  assert.match(out.notes.at(-1), /No register read holds a record under this name/);
});

test('the result stays inside the size limit and every source keeps a record', async () => {
  const long = 'A long published record sentence. '.repeat(30), link = 'https://source.example/' + 'path/'.repeat(40);
  const sections = Array.from({ length: 12 }, (_, i) => ({ source: 'Source ' + i, tool: 'example', max: 6, more: { query: 'x' },
    run: async () => ({ rows: Array.from({ length: 6 }, () => ({ source_url: link })), citations: Array.from({ length: 6 }, (_, j) => ({ kind: 'record', text: `${i}.${j} ${long}`, url: O + '/r/' + i + '/' + j })), notes: [] }) }));
  const out = await api.brief(env, { kind: 'organisation', subject: 'Example', opax_url: O + '/x', sections });
  assert.ok(new TextEncoder().encode(JSON.stringify(out)).length <= api.BRIEF_BYTES, String(JSON.stringify(out).length));
  assert.equal(out.rows.length, 12);
  assert.ok(out.rows.every(r => r.records.length >= 1));
  assert.equal(out.citations.length, out.rows.reduce((n, r) => n + r.records.length, 0));
  assert.ok(out.citations.every(c => c.text.length <= 380));
});

test('a pay record in a brief is a plain record beside the others; its structured remuneration stays with the pay tools', async () => {
  const text = 'Jane Citizen (Chief Executive), Example Agency, 2024-25 annual report: total remuneration $500,000 (base salary $400,000).';
  const out = await api.brief(env, { kind: 'body', subject: 'Example Agency', opax_url: O + '/x', sections: [{ source: 'Head pay', tool: 'annual_reports',
    run: async () => ({ rows: [{ report_url: 'https://transparency.example/report' }], citations: [{ kind: 'record', text, url: 'https://transparency.example/report', value: 500000, remuneration: { record_id: 'tp-1', total: 500000 } }], notes: [] }) }] });
  assert.deepEqual(out.citations, [{ kind: 'record', text, url: 'https://transparency.example/report', value: 500000 }]);
  assert.equal(out.rows[0].records[0].source_url, 'https://transparency.example/report');
});

test('an unknown or ambiguous person returns the roster candidates and reads no register', async () => {
  const calls = subs({ 'speech-data': { tool: 'find_people', ok: true, cite: [], notes: ['Multiple real people match equally.'], data: { match_status: 'ambiguous', people: [], candidates: [{ name: 'Alex Member' }, { name: 'Alexis Member' }] } } });
  const out = await run('Member', 'person');
  assert.deepEqual([out.rows, out.citations, out.candidates], [[], [], ['Alex Member', 'Alexis Member']]);
  assert.deepEqual(calls.map(c => c.name), ['speech-data']);
});

test('a state member is not asked for federal pay, expenses, bills or party receipts', async () => {
  const state = structuredClone(person);
  Object.assign(state.data.people[0], { states: ['nsw'], chambers: ['nsw_la'], representation: [{ jurisdiction: 'nsw', chamber: 'nsw_la', electorate: 'Exampleville', state: 'NSW' }] });
  const calls = subs({ ...personAnswers, 'speech-data': state, 'access-registers': one('Alex Member has an exported meeting entry with Example Council, dated 2026-09-30.', O + '/access.json', { latest_diary_url: 'https://nsw.example/diary.pdf' }) });
  const out = await run('Alex Member', 'person');
  assert.deepEqual([...new Set(calls.map(c => c.name))].sort(), ['access-registers', 'corpus-records', 'interests', 'member-divisions', 'speech-data']);
  assert.equal(calls.find(c => c.name === 'member-divisions').args.chamber, 'nsw_la', 'votes are read in their own chamber');
  // A JSON export is not a page: the record links to the register's page, and to the diary it came from.
  assert.deepEqual(source(out, 'Ministerial diary').records[0], { label: 'Alex Member has an exported meeting entry with Example Council, dated…', opax_url: O + '/money/access', source_url: 'https://nsw.example/diary.pdf' });
});

test('a body brief reads the annual report, contracts, grants, integrity, advertising and hearings for the name', async () => {
  const calls = subs({
    contracts: a => a.find_agency ? { id: 'a-00000000000000000001', name: 'Example Transport Agency', total: 1 } : one('Example Transport Agency: $10,000,000 across 12 published contracts', O + '/subject/agency/a-00000000000000000001', { supplier: 'Example Supplier Pty Ltd' }),
    'annual-reports': a => a.view === 'profile' ? one('Example Transport Agency, 2024-25 annual report: departmental total expenses 5000 ($\'000); ongoing staff 40.', 'https://transparency.example/report-2024-25', {}, { total: 3 })
      : a.view === 'agency_heads' ? one('Jane Citizen (Chief Executive), Example Transport Agency, 2024-25: total remuneration $500,000.', 'https://transparency.example/kmp', { body: 'Example Transport Agency', report_url: 'https://transparency.example/report-2024-25' }) : none,
    'corpus-records': { rows: [{ record_id: 'speech-9', speaker: 'Jane Citizen', date: '2026-10-20', title: 'Estimates: Example Transport Agency', excerpt: 'The agency delivered the program.', url: O + '/doc/speech-9', source_url: 'https://aph.example/estimates/9' }], citations: [], notes: [] },
  });
  const out = await run('Example Transport Agency', 'body');
  assert.deepEqual(out.rows.map(r => r.source), ['Annual report: spending and staff', 'Annual report: pay of the head of the body', 'Contracts and largest suppliers (AusTender)', 'Campaign advertising', 'Estimates and committee hearings naming it']);
  assert.equal(out.opax_url, O + '/subject/agency/a-00000000000000000001');
  // Advertising is listed by advertiser from the published register: this body's rows only.
  assert.deepEqual(out.citations.filter(c => /recorded \$/.test(c.text)).map(c => [c.text, c.url, c.value]), [['Road safety for Example Transport Agency recorded $1,500,000 for media advertising buy in financial year 2024-25 ($ (excluding GST)).', 'https://gov.example/advertising-2024-25', 1500000]]);
  assert.deepEqual(source(out, 'Estimates').records[0], { label: 'Jane Citizen, 2026-10-20, Estimates: Example Transport Agency: “The a…', opax_url: O + '/doc/speech-9', source_url: 'https://aph.example/estimates/9' });
  assert.deepEqual(source(out, 'Annual report: spending').more, { tool: 'annual_reports', arguments: { view: 'profile', body: 'Example Transport Agency' } });
  assert.ok(calls.some(c => c.name === 'agency-reports' && c.args.agency === 'Example Transport Agency'), 'state and territory annual reports are read too');
  assert.deepEqual(out.no_records, ['Annual report: organisations it paid', 'State or territory annual report figures', 'Largest grants it awarded', 'Integrity commission reports naming it', 'Ministerial diary meetings']);
});

test('an organisation brief takes a supplier identity only from an exact name, and never lists a namesake', async () => {
  const profile = suppliers => a => a.kind === 'supplier' && a.query ? { rows: suppliers, citations: suppliers.map(s => ({ kind: 'record', text: s.name, url: 'https://tenders.example/' })), notes: [] }
    : a.kind === 'supplier' && a.section === 'receipts' ? one('Example Widgets to Example Party: AUD 5000 across 1 disclosed receipt records.', 'https://aec.example/', { full_record_url: O + '/subject/supplier/' + a.record_id })
    : a.kind === 'connection' ? { rows: [{ name: 'Example Widgets Families Association' }, { name: 'Example Widgets' }], citations: [{ kind: 'record', text: 'Example Widgets Families Association: connection.', url: O + '/connections?entity=1' }, { kind: 'record', text: 'Example Widgets: connection.', url: O + '/connections?entity=2' }], notes: [] } : none;
  const answers = suppliers => ({ 'entity-profile': profile(suppliers), contracts: one('Department of Examples awarded Example Widgets Pty Ltd $3,000,000 across 4 Commonwealth contracts.', O + '/subject/supplier/s-00000000000000000001', { supplier: 'Example Widgets Pty Ltd' }),
    'money-totals': one('Example Widgets Pty Ltd: $5,000 in federal disclosed receipts to Example Party.', O + '/money?focus=example', { donor: 'Example Widgets Pty Ltd' }), 'access-registers': a => a.register === 'lobbyists' ? one('Example Widgets is listed as a client of Example Advisory Pty Ltd.', O + '/access.json', { client: 'Example Widgets' }) : none });
  let calls = subs(answers([{ name: 'Example Widgets Pty Ltd', record_id: 's-00000000000000000001', abn: '12345678901' }]));
  let out = await run('Example Widgets', 'organisation');
  assert.deepEqual(out.identity, { name: 'Example Widgets Pty Ltd', abn: '12345678901', supplier_id: 's-00000000000000000001' });
  assert.equal(out.opax_url, O + '/subject/supplier/s-00000000000000000001');
  assert.deepEqual(out.rows.map(r => r.source), ['Commonwealth contracts received (AusTender)', 'Receipts disclosed by parties from this name', 'Party receipts linked to the supplier identity', 'Lobbyists registered for it as a client', 'Audited connections (speeches, releases and grants)']);
  assert.deepEqual(source(out, 'Audited connections').records.map(r => r.opax_url), [O + '/connections?entity=2'], 'the namesake association is left out');
  assert.ok(calls.some(c => c.name === 'entity-profile' && c.args.kind === 'tax_charity' && c.args.record_id === '12345678901'));
  // Searching every member's declarations reads each member's file, so the brief points to that tool instead of calling it.
  assert.deepEqual(out.also, [{ source: 'Members\' declared interests naming it', tool: 'declared_interests', arguments: { query: 'Example Widgets' } }]);
  assert.ok(!calls.some(c => c.name === 'interests'));
  // A directory hit under another name gives no identity: only the name-based registers are read.
  calls = subs(answers([{ name: 'Hills Example Community', record_id: 's-00000000000000000002', abn: '10987654321' }]));
  out = await run('Example Widgets', 'organisation');
  assert.equal(out.identity, undefined);
  assert.equal(out.opax_url, O + '/search?q=Example+Widgets');
  assert.ok(!calls.some(c => c.args.record_id), JSON.stringify(calls));
  assert.ok(!source(out, 'Party receipts linked'));
});

test('money for a party or a seat is shown only beside a sitting member', async () => {
  const former = structuredClone(person);
  former.data.people[0].current = false;
  const calls = subs({ ...personAnswers, 'speech-data': former });
  const out = await run('Alex Member', 'person');
  assert.ok(!calls.some(c => c.name === 'money-totals' || c.name === 'grants'), 'party totals and seat grants cover years a former member did not serve');
  assert.ok(!out.rows.some(r => /party|electorate/.test(r.source)));
  assert.ok(source(out, 'Pay') && source(out, 'Declared interests'));
});

test('a roster that cannot be read is reported as an outage, not as "not a parliamentarian"', async () => {
  for (const answer of [{ tool: 'find_people', ok: false, error: 'The parliamentary roster is unavailable.', cite: [], notes: [] }, async () => { throw Error('asset read failed'); }]) {
    const calls = subs({ 'speech-data': answer }), out = await run('Alex Member', 'person');
    assert.match(out.error, /roster could not be read/);
    assert.deepEqual([out.rows, out.citations, out.candidates], [[], [], undefined]);
    assert.equal(calls.length, 1);
  }
});

test('Ask is offered the one dossier tool; the public MCP listing is unchanged', () => {
  const spec = reg.askToolSpecs.find(s => s.name === 'dossier');
  assert.ok(spec && reg.getAskTool('dossier'));
  assert.deepEqual(spec.input.required, ['subject', 'kind']);
  assert.deepEqual(spec.input.properties.kind.enum, ['person', 'body', 'organisation']);
  for (const word of ['overview', 'profile', 'rundown', 'what do we know about', 'connections']) assert.ok(spec.description.includes(word), word);
  assert.ok(!/\b(?:never|do not|don't|must not)\b/i.test(spec.description), 'the description says what to do');
  assert.deepEqual(reg.parseToolArgs('dossier', { subject: 'CSIRO', kind: 'body' }, true), { subject: 'CSIRO', kind: 'body' });
  assert.throws(() => reg.parseToolArgs('dossier', { subject: 'CSIRO', kind: 'company' }, true));
  assert.throws(() => reg.parseToolArgs('dossier', { subject: 'CSIRO' }, true));
  assert.ok(!reg.MCP_DIRECT.has('dossier') && !Object.hasOwn(reg.MCP_TEXT, 'dossier'));
  assert.equal(reg.getAskTool('dossier').askOnly, true);
  assert.ok(!reg.listTools().some(t => t.name === 'dossier'), 'not in the public tool listing');
  // One tool, small: every Ask tool's specification is reserved against each turn's spend.
  assert.ok(JSON.stringify({ name: spec.name, description: spec.description, schema: spec.input }).length < 800);
});
