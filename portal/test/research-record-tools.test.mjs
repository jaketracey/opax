import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { MockLanguageModelV4 } from 'ai/test';
// MCP adds two fields that Ask's copy of a result does not carry: the record-text notice and a former-name note.
const mcpOnly = value => { if (!value || typeof value !== 'object' || Array.isArray(value)) return value; const { record_text_notice, deprecated, ...rest } = value; return rest; };

// The published tables are D1; these fixtures replace the in-process table API and record each query.
const tableQueries = [];
globalThis.__recordTables = {};
const fakeTables = { name: 'fake-table-api', setup(b) {
  b.onResolve({ filter: /^\.\.\/table-api$/ }, () => ({ path: 'fake-table-api', namespace: 'fixture' }));
  b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ loader: 'js', contents: `export async function tableApi(request) {
    const url = new URL(request.url), name = url.pathname.slice('/api/table/'.length), params = Object.fromEntries(url.searchParams)
    globalThis.__recordQueries.push({ name, params })
    const rows = (globalThis.__recordTables[name] ?? (() => []))(params)
    return Response.json({ rows, total: rows.length, page: 1, pageSize: rows.length, facets: {} })
  }` }));
} };
globalThis.__recordQueries = tableQueries;
async function load(contents, plugins = [], platform = 'browser') {
  const out = await build({ stdin: { contents, resolveDir: new URL('../', import.meta.url).pathname }, bundle: true, write: false, platform, format: 'esm', plugins, external: ['node:*'] });
  return import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
}
const api = { ...await load("export * from './src/agentic-ask';export * from './src/research-loop';export * from './src/research-credit';export * from './src/agentic-tools';export * from './src/tools/index';export {linkAskSources} from './src/ask-source-links';", [fakeTables]),
  ...await load("export { communityMcp } from './src/community-mcp';", [fakeTables], 'node') };
const originalFetch = globalThis.fetch;
globalThis.fetch = async () => { throw Error('Record tool tests must never call production or generation'); };
test.after(() => { globalThis.fetch = originalFetch; });

// Invented people, agencies and suppliers only.
const assets = {
  '/bills/index.json': { bills: [{ key:'au-federal-s1234', title:'Public Contracts Bill 2026', sponsor:'EXAMPLE, Robin', introduced:'2026-07-02', status:'before_parliament' }] },
  '/bills/au-federal-s1234.json': { key:'au-federal-s1234', title:'Public Contracts Bill 2026', sponsor:'EXAMPLE, Robin', introduced:'2026-07-02', status:'before_parliament',
    summary:{sentences:['The bill would require agencies to publish contracts.', 'It would apply to 30% of contracts.']}, sources:[{url:'https://example.org/original'}] },
  '/expenses.json': {meta:{from:'2025Q01',to:'2025Q04',quarters:4},names:{'robin example':'P1'},people:{P1:{name:'Robin Example',total:999999,by_year:[[2025,123456]]}}},
  '/pay.json': { meta: { as_of: '2026-10-04', sources: [{ id: 'mp-determination', url: 'https://www.remtribunal.gov.au/fixture' }] }, base: [{ amount: 200000 }],
    offices: { cabinet: { label: 'Cabinet Minister', kind: 'ministerial', pct: 72.5 }, treasurer: { label: 'Treasurer', kind: 'ministerial', pct: 87.5 } },
    current: [{ id: 'P1', name: 'Robin Example', party: 'Labor', chamber: 'senate', post: 'Minister for Fixtures (Cabinet)', pct: 72.5, salary: 345000 },
      { id: 'P2', name: 'Sam Sample', party: 'Labor', chamber: 'representatives', post: 'Assistant Minister for Tests', pct: 25, salary: 250000 },
      { id: 'P3', name: 'Jo Shadow', party: 'Liberal', chamber: 'representatives', post: 'Shadow Minister for Fixtures', pct: 25, salary: 250000 },
      { name: 'Lee Backbench', party: 'Greens', chamber: 'senate', post: 'Senator', pct: 0, salary: 200000 }],
    names: { 'robin example': 'P1', 'sam sample': 'P2', 'lee backbench': 'P4' }, people: { P1: { name: 'Robin Example', pid: '1' }, P2: { name: 'Sam Sample', pid: '2' }, P3: { name: 'Jo Shadow', pid: '3' }, P4: { name: 'Lee Backbench' } } },
  '/parliamentarians.json': { people: [{ name: 'Robin Example', speeches: 10 }, { name: 'Sam Sample', speeches: 5 }, { name: 'Lee Backbench', speeches: 3 }] },
  '/agencies.json': { agencies: [{ id: 'a-00000000000000000001', name: 'Department of Fixtures', total: 9e9, count: 900 }, { id: 'a-00000000000000000002', name: 'Fixtures Review Commission', total: 1e6, count: 3 }] },
  '/agencies/a-00000000000000000001.json': { id: 'a-00000000000000000001', name: 'Department of Fixtures', total: 9e9, count: 900, first_year: 2013, last_year: 2026,
    suppliers: [{ id: 's-00000000000000000001', name: 'Example Shipyards Pty Ltd', total: 4e9, count: 12 }, { id: 's-00000000000000000002', name: 'Sample Systems Ltd', total: 2e9, count: 40 }] },
  '/electorates/manifest.json': { index_url: '/electorates/releases/abc123/index.json' },
  '/electorates/releases/abc123/index.json': { electorates: [{ name: 'Westfield', jurisdiction: 'federal', state_code: 'wa' }, { name: 'Coastline', jurisdiction: 'federal', state_code: 'wa' }, { name: 'Eastfield', jurisdiction: 'federal', state_code: 'nsw' }] },
};
const env = { TABLE_DB: {}, asset: async path => structuredClone(assets[path] ?? null), origin: 'https://opax.com.au' };
const tool = name => api.getTool(name);

test('pay: a missing office file leaves MP salaries and instrument links available', async () => {
  globalThis.__recordTables.instruments = params => /departmental secretaries/.test(params.q) ? [{ id: 'F2026L00746', title: 'Remuneration Tribunal (Departmental Secretaries) Determination 2026', registered: '2026-06-18' }] : [];
  const person = await tool('parliamentary_pay').handler(env, { person: 'Robin Example' });
  assert.match(person.citations[0].text, /^Robin Example \(Labor\): \$345,000 a year as Minister for Fixtures \(Cabinet\) \(base salary plus 72\.5%\), as at 2026-10-04$/);
  const office = await tool('parliamentary_pay').handler(env, { office: 'Treasurer' });
  assert.match(office.citations[0].text, /^Treasurer: \$375,000 a year \(base salary plus 87\.5%/);
  for (const office of ['Secretary of the Department of Defence', 'agency heads', 'Foreign Affairs secretaries']) {
    const out = await tool('parliamentary_pay').handler(env, { office });
    assert.match(out.citations[0].text, /^The public office rates are unavailable/, office);
    assert.equal(out.rows.length, 0);
    assert.match(out.notes.join(' '), /annual_reports.*remuneration/);
    assert.match(out.citations[0].text, /annual report/);
    assert.equal(out.citations[1].url, 'https://opax.com.au/instrument/F2026L00746');
    assert.match(out.citations[1].text, /Departmental Secretaries/);
    assert.doesNotMatch(out.citations.map(c => c.text).join(' '), /does not hold|not the amounts/);
    assert.ok(!out.citations.some(c => /\$/.test(c.text)), 'no figure is offered for an office OPAX does not hold');
  }
  // A Parliamentary Secretary is an MP post, not a public servant.
  const parlsec = await tool('parliamentary_pay').handler(env, { office: 'Parliamentary Secretary' });
  assert.ok(!parlsec.citations.some(c => /does not hold/.test(c.text)));
});

test('contracts: an agency phrase resolves to the largest matching buyer and lists its biggest suppliers', async () => {
  const out = await tool('contracts').handler(env, { agency: 'Fixtures', limit: 2 });
  assert.deepEqual(out.citations.map(c => c.text), [
    'Department of Fixtures: $9,000,000,000 across 900 published contracts (2013 to 2026)',
    'Example Shipyards Pty Ltd: $4,000,000,000 across 12 Department of Fixtures contracts',
    'Sample Systems Ltd: $2,000,000,000 across 40 Department of Fixtures contracts']);
  assert.equal(out.citations[1].url, 'https://opax.com.au/subject/supplier/s-00000000000000000001');
  const none = await tool('contracts').handler(env, { agency: 'Invented Bureau' });
  assert.equal(none.citations.length, 0); assert.match(none.notes[0], /No Commonwealth agency/);
});

test('grants: a state filters by its federal electorates, one row per recipient, and individual recipients are not named', async () => {
  tableQueries.length = 0;
  globalThis.__recordTables.grants = () => [
    { id: 'GA1', title: 'Harbour works', recipient: 'Example Ports Ltd', recipientId: 'abn:1', recipientAvailable: 1, recipientKind: 'company', agency: 'Department of Fixtures', amount: 5e6, year: 2024, electorate: 'Westfield', jurisdiction: 'federal' },
    { id: 'GA2', title: 'Harbour works stage 2', recipient: 'Example Ports Ltd', recipientId: 'abn:1', recipientAvailable: 1, recipientKind: 'company', agency: 'Department of Fixtures', amount: 4e6, year: 2025, electorate: 'Westfield', jurisdiction: 'federal' },
    { id: 'GA3', title: 'Study award', recipient: 'Private Person', recipientId: 'person:x', recipientAvailable: 1, recipientKind: 'person', agency: 'Department of Fixtures', amount: 1e6, year: 2025, electorate: 'Coastline', jurisdiction: 'federal' }];
  const out = await tool('grants').handler(env, { state: 'wa' });
  const q = tableQueries.at(-1).params;
  assert.deepEqual(JSON.parse(q['f.electorate']).sort(), ['Coastline', 'Westfield']); assert.deepEqual(JSON.parse(q['f.jurisdiction']), ['federal']); assert.equal(q.sort, 'amount:desc');
  assert.equal(out.citations.length, 2);
  assert.match(out.citations[0].text, /^Example Ports Ltd: \$5,000,000 grant "Harbour works"/);
  assert.match(out.citations[1].text, /^An individual recipient: /); assert.ok(!JSON.stringify(out).includes('Private Person'));
  const every = await tool('grants').handler(env, { state: 'wa', each: 'grant' });
  assert.equal(every.citations.length, 3);
});

test('interests: ministers are the sitting ministers without shadows; several members are summarised one line each', async () => {
  assets['/interests/index.json'] = {people:{'1':{name:'Robin Example'},'2':{name:'Sam Sample'},'3':{name:'Jo Shadow'}}};
  const register = (name,chamber,date,items) => ({name,chamber,jurisdiction:'federal',as_at:date,buckets:{shareholdings:{count:items.length,items}}});
  assets['/interests/1.json'] = register('Robin Example','senate','2026-05-01',[
    {holder:'self',description:'Example Bank'}, {holder:'spouse',description:'Sample Mining'}]);
  assets['/interests/2.json'] = register('Sam Sample','house','2026-04-01',[{holder:'self',description:'Fixture Fund'}]);
  assets['/interests/3.json'] = register('Jo Shadow','house','2026-04-01',[{holder:'self',description:'Excluded shadow holding'}]);
  const out = await tool('declared_interests').handler(env, { ministers: true, category: 'shareholdings' });
  assert.deepEqual(out.rows.map(r=>r.name), ['Robin Example','Sam Sample']);
  assert.match(out.citations[0].text, /Robin Example \(Senate\) declared shareholdings: Example Bank.*Sample Mining held by their spouse or partner/);
  assert.match(out.citations[1].text, /Sam Sample \(House of Representatives\) declared shareholdings: Fixture Fund/);
  assert.ok(!JSON.stringify(out).includes('Excluded shadow holding'));
  assert.match(out.notes[0], /not evidence of a conflict/);
});

test('every record tool is a register on MCP with its registry schema, and bad input is a tool error before any read', async () => {
  const token = 'opax_' + 'B'.repeat(43);
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))].map(v => v.toString(16).padStart(2, '0')).join('');
  let reads = 0;
  const mcpEnv = { COMMUNITY_ENABLED: 'true', COMMUNITY_ORIGIN: 'https://opax.com.au', TABLE_DB: {},
    COMMUNITY_DB: { prepare(sql) { let args; return { bind(...v) { args = v; return this; }, async first() { if (sql.startsWith('SELECT m.')) return args[0] === hash ? { id: 'm', key_id: 'k' } : null; if (sql.startsWith('INSERT INTO community_limits')) return { hits: 1 }; throw Error('Unexpected SQL'); }, async run() { return { success: true }; } }; } },
    ASSETS: { async fetch(req) { reads++; const body = assets[new URL(req.url).pathname]; return body ? Response.json(body) : new Response('missing', { status: 404 }); } } };
  const send = async (method, params) => (await api.communityMcp(new Request('https://opax.com.au/mcp', { method: 'POST', headers: { authorization: 'Bearer ' + token, accept: 'application/json, text/event-stream', 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }), mcpEnv, async () => { throw Error('no public reads'); })).json();
  const listed = (await send('tools/list', {})).result.tools;
  for (const name of ['find_records', 'parliamentary_pay', 'member_expenses', 'contracts', 'grants', 'declared_interests']) {
    const entry = listed.find(t => t.name === 'query_register');
    assert.ok(entry.inputSchema.properties.register.enum.includes(name), name); assert.equal(entry.annotations.readOnlyHint, true);
    // The same tool is on the Ask loop, with the same schema unless it declares arguments MCP does not list yet.
    assert.deepEqual(api.TOOL_SPECS.find(t => t.name === name).input, tool(name).askInputSchema ?? tool(name).inputSchema);
  }
  // member_expenses' itemised arguments are Ask's for now: MCP's guide does not list them and MCP refuses them unread.
  const guide = (await send('tools/call', { name: 'register_guide', arguments: { register: 'member_expenses' } })).result.structuredContent;
  assert.deepEqual(Object.keys(guide.arguments.properties), ['person', 'year', 'since', 'until']);
  assert.doesNotMatch(JSON.stringify(guide), /itemised/);
  for (const args of [{ person: 'Robin Example', year: 2025, detail: 'itemised' }, { person: 'Robin Example', year: 2025, category: 'fares' }]) {
    for (const call of [{ name: 'member_expenses', arguments: args }, { name: 'query_register', arguments: { register: 'member_expenses', arguments: args } }]) {
      assert.equal((await send('tools/call', call)).result?.isError, true, JSON.stringify(call));
    }
  }
  for (const [name, args] of [['contracts', { limit: 99 }], ['grants', { state: 'western australia' }], ['declared_interests', { category: 'yachts' }], ['parliamentary_pay', { person: 'x'.repeat(200) }], ['find_records', {}], ['grants', { from_year: 2025, to_year: 2020 }]]) {
    const rpc = await send('tools/call', { name, arguments: args });
    assert.equal(rpc.result?.isError, true, name + JSON.stringify(args));
  }
  assert.equal(reads, 0);
  const expenses = await send('tools/call', {name:'member_expenses',arguments:{person:'Robin Example',year:2025}});
  const expenseData = expenses.result.structuredContent;
  const askExpenses = await api.TOOL_SPECS.find(t=>t.name==='member_expenses').run(env,{person:'Robin Example',year:2025});
  assert.deepEqual(mcpOnly(expenseData),askExpenses.data);
  assert.equal(expenseData.rows[0].amount_aud,123456);
  assert.match(expenseData.citations[0].text,/calendar year 2025/);
  const pay = await send('tools/call', { name: 'parliamentary_pay', arguments: { person: 'Robin Example' } });
  assert.match(pay.result.structuredContent.citations[0].text, /\$345,000 a year/);
});

// ---------------------------------------------------------------- loop answers with record facts
const call = (name, args, id = 'c') => ({ type: 'tool-call', toolName: name, toolCallId: id, input: JSON.stringify(args) });
const reply = calls => ({ content: calls, finishReason: { unified: 'tool-calls', raw: 'tool_calls' }, usage: { inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 5, text: 5, reasoning: 0 } }, warnings: [] });
const passageId = 'b'.repeat(32) + '/t/body/0-80', passageText = 'Robin Example said the fixture contracts must be published in full.';
function loop(question, responses, scope = { people: [], parties: [], bills: [], ambiguous: false, unresolved: false }) {
  const failures = [], m = new MockLanguageModelV4({ doGenerate: responses });
  const deps = { ...env, toolEnv: { TABLE_DB: {} }, asset: env.asset,
    kb: async path => path !== '/find' ? { fulltext: { total: 7, facets: {} } } : { resources: { ['b'.repeat(32)]: { slug: 'speech-1', title: 'Contracts debate', origin: { collaborators: ['Robin Example'] }, fields: { body: { paragraphs: { [passageId]: { text: passageText } } } } } } },
    generate: async () => ({ text: '{}' }), onResearchFailure: async e => failures.push(e),
    research: api.createResearch({ model: m, modelBudgetSpent: async () => false, dailyBudget: { reserve: async () => ({ settle: async () => {} }) }, creditCooldown: api.createResearchCreditCooldown(), readRecord: async () => ({ text: passageText, speaker: 'Robin Example' }) }) };
  return api.runAgentic(question, deps, async () => {}, 40_000, api.inferPeriod(question), {}, scope).then(out => ({ out, failures, m }));
}

test('a policy proposal gets a cited explanation, even when another point fails its figure check', async () => {
  const question = 'What has Robin Example proposed about public contracts?';
  const args = { person:'Robin Example', query:'contracts' };
  const result = await api.TOOL_SPECS.find(t=>t.name==='sponsored_bills').run({...env,toolEnv:{explainProposals:true}},args);
  assert.match(result.cite[1].label,/publish contracts.*30%/);
  assert.equal(result.cite[1].url,'https://opax.com.au/bill/au-federal-s1234');
  const original = await tool('sponsored_bills').handler(env,args);
  assert.equal(original.citations[1].url,'https://example.org/original');
  assert.doesNotMatch(original.citations[1].text,/30%/);
  const { out, failures } = await loop(question, [
    reply([call('sponsored_bills',args,'a'),call('search',{query:'fixture contracts'},'b')]),
    reply([call('answer',{facts:[1,2],points:[
      {claim:'Robin Example called for contracts to be published in full.',id:passageId,quote:'the fixture contracts must be published in full'},
      {claim:'The bill would apply to 99% of contracts.',id:'fact-2',quote:'of contracts'},
    ]},'c')]),
  ]);
  assert.deepEqual(failures,[]);
  assert.match(out.answer,/published in full/);
  assert.doesNotMatch(out.answer,/99%|before_parliament|recorded sponsor|attributable sponsored/);
  assert.ok(out.qualitative.citations[passageId]?.length);
});

test('a checked proposal can cite a speech and the published bill together without another rewrite', async () => {
  const { out, failures, m } = await loop('What has Robin Example proposed about public contracts? Use the bill summaries and speeches.', [
    reply([call('sponsored_bills',{person:'Robin Example',query:'contracts'},'a'),call('search',{query:'fixture contracts'},'b')]),
    reply([call('answer',{facts:[1,2],points:[
      {claim:'Robin Example called for contracts to be published in full.',id:passageId,quote:'the fixture contracts must be published in full'},
      {claim:'The bill would apply to 30% of contracts.',id:'fact-2',quote:'30% of contracts'},
    ]},'c')]),
  ]);
  assert.deepEqual(failures,[]);
  assert.match(out.answer,/published in full/);
  assert.match(out.answer,/30% of contracts/);
  assert.ok(out.qualitative.citations[passageId]?.length);
  assert.ok(out.qualitative.sources.some(s=>s.cited && s.resource==='fact-2' && s.kind==='bill' && s.url.endsWith('/bill/au-federal-s1234')));
  const linked = api.linkAskSources(out.qualitative, out.source_links);
  const bill = linked.sources.find(s=>s.resource==='fact-2');
  assert.equal(bill.title,'Public Contracts Bill 2026');
  assert.equal(bill.slug,'bill-au-federal-s1234');
  assert.equal(bill.url,'https://opax.com.au/bill/au-federal-s1234');
  assert.equal(bill.sourceUrl,'https://example.org/original');
  assert.equal(bill.machine,true);
  assert.equal(bill.sponsor,'Robin Example');
  assert.equal(bill.excerpt_label,'Machine-written bill summary');
  assert.match(bill.snippet,/^The bill would require agencies.*30%/);
  assert.deepEqual(linked.citations, out.qualitative.citations);
  assert.ok(linked.sources.some(s=>s.kind==='speech' && !s.machine));
  const other = { ...bill, title: 'Another record', url: 'https://example.org/other', machine: false };
  assert.equal(api.linkAskSources({ sources: [other] },out.source_links).sources[0].machine,false);
  assert.equal(m.doGenerateCalls.length,2);
});

test('a register-only finish for a proposal is prompted to explain the measure, with the summary retained if writing stops',async()=>{
  const question = 'What has Robin Example proposed about public contracts?';
  const {out} = await loop(question,[
    reply([call('sponsored_bills',{person:'Robin Example',query:'contracts'},'lookup')]),
    reply([call('finish',{facts:[1,2]},'titles')]),
    reply([call('finish',{facts:[1,2]},'again')]),
  ]);
  assert.ok(out.answered);
  assert.match(out.answer,/publish contracts/);
  assert.doesNotMatch(out.answer,/before_parliament|attributable sponsored|recorded sponsor/);
  assert.ok(out.qualitative.sources.some(s=>s.cited&&s.url.endsWith('/bill/au-federal-s1234')));
});

test('a qualitative rewrite answers from record facts and the checked point once, each cited', async () => {
  const { out, failures, m } = await loop('Which suppliers got the Department of Fixtures contracts, and what was said about them?', [
    reply([call('contracts', { agency: 'Department of Fixtures', limit: 2 }, 'a'), call('search', { query: 'fixture contracts' }, 'b')]),
    reply([call('answer', { facts: [2, 3, 2, 99], points: [{ claim: 'Robin Example said the contracts must be published in full.', id: passageId, quote: 'the fixture contracts must be published in full' }] }, 'c')]),
    {...reply([]),content:[{type:'text',text:JSON.stringify({sentences:[{text:'Example Shipyards Pty Ltd recorded $4,000,000,000 across 12 Department of Fixtures contracts.',facts:[1]},{text:'Sample Systems Ltd recorded $2,000,000,000 across 40 Department of Fixtures contracts.',facts:[2]},{text:'Robin Example said the contracts must be published in full.',facts:[3]}]})}],finishReason:{unified:'stop',raw:'stop'}}]);
  assert.deepEqual(failures, []); assert.equal(out.answered, true); assert.equal(out.research.mode, 'loop');
  const lines = out.answer.split('\n\n');
  assert.equal(lines[0], 'Example Shipyards Pty Ltd recorded $4,000,000,000 across 12 Department of Fixtures contracts.');
  assert.equal(lines[1], 'Sample Systems Ltd recorded $2,000,000,000 across 40 Department of Fixtures contracts.');
  const point=lines.find(line=>line.includes('Robin Example said'));
  assert.equal(point, 'Robin Example said the contracts must be published in full.');
  assert.equal(out.answer.split(point).length,2)
  assert.doesNotMatch(out.answer, /published contract values/);
  assert.match(out.qualitative.coverage?.note??'', /published contract values/);
  assert.deepEqual(out.qualitative.citations['fact-2/t/body/0'], [[0, Array.from(lines[0]).length]]);
  const pointStart = Array.from(out.answer.slice(0,out.answer.indexOf(point))).length;
  assert.deepEqual(out.qualitative.citations[passageId], [[pointStart, pointStart + Array.from(point).length]]);
  assert.equal(out.qualitative.sources.find(s => s.resource === 'fact-2').url, 'https://opax.com.au/subject/supplier/s-00000000000000000001');
  // Tool output shows each fact once, with global ids.
  assert.match(JSON.stringify(m.doGenerateCalls[1].prompt).replace(/\\"/g, '"'), /"id":2,"text":"Example Shipyards/);
});

test('record facts obey the named scope; an unresolved name still answers from the facts it selected', async () => {
  const scope = { people: ['Robin Example'], parties: [], bills: [], ambiguous: false, unresolved: false };
  const named = await loop('What has Robin Example said about gambling, and how often?', [
    reply([call('count_speeches', { topic: 'gambling', group_by: 'none' }, 'a'), call('count_speeches', { topic: 'gambling', speaker: 'Robin Example', group_by: 'none' }, 'b')]),
    reply([call('answer', { facts: [1, 2] }, 'c')])], scope);
  assert.deepEqual(named.failures, []); assert.equal(named.out.answered, true);
  assert.equal(named.out.answer.split('\n')[0], 'Robin Example recorded 7 chamber speeches labelled gambling.');
  assert.ok(!named.out.answer.split('\n').includes('- 7 chamber speeches labelled gambling'));
  const unresolved = await loop('What has Pat Unknownname said about contracts?', [
    reply([call('parliamentary_pay', { person: 'Robin Example' }, 'a')]), reply([call('answer', { facts: [1] }, 'b')]), reply([call('answer', { facts: [1] }, 'c')])],
    { people: [], parties: [], bills: [], ambiguous: false, unresolved: true });
  assert.doesNotMatch(unresolved.out.answer, /OPAX has no record/);
  assert.match(unresolved.out.answer, /^Robin Example \(Labor\) recorded \$345,000 a year as Minister for Fixtures/); assert.deepEqual(unresolved.failures, []);
});

test('finish outside the numerical shapes answers with record facts only', async () => {
  const { out, failures } = await loop('Which suppliers got the Department of Fixtures contracts?', [
    reply([call('contracts', { agency: 'Fixtures', limit: 1 }, 'a')]), reply([call('finish', { facts: [1, 2] }, 'b')])]);
  assert.deepEqual(failures, []); assert.equal(out.answered, true);
  assert.match(out.answer,/^Example Shipyards Pty Ltd recorded \$4,000,000,000/);assert.match(out.answer,/Department of Fixtures recorded \$9,000,000,000 across 900 published contracts \(2013 to 2026\)/);
});

test('person_quotes on MCP: one person\'s own speeches, newest first, one excerpt per speech, each checked in their own turn', async () => {
  const token = 'opax_' + 'C'.repeat(43);
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))].map(v => v.toString(16).padStart(2, '0')).join('');
  const turn = 'We must cap poker machine losses at one dollar a spin, and the industry has fought every reform.';
  const records = { 'speech-1': { text: turn, speaker: 'Robin Example' }, 'speech-2': { text: 'Another member spoke first.\n\nRobin Example: ' + turn, speaker: 'Robin Example' }, 'speech-3': { text: turn, speaker: 'Casey Sample' } };
  const results = [
    { slug: 'speech-1', speaker: 'Robin Example', date: '2012-05-10', title: 'Gambling', party: 'Labor', snippet: '… cap poker machine losses at one dollar a spin …' },
    { slug: 'speech-1', speaker: 'Robin Example', date: '2012-05-10', title: 'Gambling', party: 'Labor', snippet: 'the industry has fought every reform' },
    { slug: 'speech-4', speaker: 'Robin Example', date: '2020-01-01', title: 'Gambling again', party: 'Labor', snippet: 'words that are not in the record at all here' },
    { slug: 'speech-3', speaker: 'Casey Sample', date: '2024-01-01', title: 'Other', party: 'Greens', snippet: 'cap poker machine losses at one dollar a spin' }];
  records['speech-4'] = { text: turn, speaker: 'Robin Example' };
  const reads = [];
  const mcpEnv = { COMMUNITY_ENABLED: 'true', COMMUNITY_ORIGIN: 'https://opax.com.au', TABLE_DB: {},
    COMMUNITY_DB: { prepare(sql) { let args; return { bind(...v) { args = v; return this; }, async first() { if (sql.startsWith('SELECT m.')) return args[0] === hash ? { id: 'm', key_id: 'k' } : null; if (sql.startsWith('INSERT INTO community_limits')) return { hits: 1 }; throw Error('Unexpected SQL'); }, async run() { return { success: true }; } }; } },
    ASSETS: { async fetch(req) { return new URL(req.url).pathname === '/parliamentarians.json' ? Response.json(assets['/parliamentarians.json']) : new Response('missing', { status: 404 }); } } };
  const sources = Object.fromEntries(results.map(r => [r.slug, { slug: r.slug, title: r.title,
    origin: { collaborators: [records[r.slug].speaker], created: r.date },
    usermetadata: { classifications: [{ labelset: 'kind', label: 'speech' }, { labelset: 'state', label: 'federal' }, { labelset: 'chamber', label: 'representatives' }] },
    data: { texts: { body: { value: { body: records[r.slug].text } } } } }]));
  Object.assign(mcpEnv, { ARAG_ZONE: 'test-zone', ARAG_KB_ID: 'fixture', ARAG_KB_TOKEN: 'fixture-token' });
  const priorFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    assert.match(String(url), /^https:\/\/test-zone\.rag\.progress\.cloud\//);
    reads.push({ path: new URL(url).pathname, body: init.body ? JSON.parse(init.body) : null });
    if (new URL(url).pathname.endsWith('/find')) return Response.json({ resources: sources });
    return Response.json(sources[new URL(url).pathname.split('/').at(-1)]);
  };
  try {
    const rpc = await (await api.communityMcp(new Request('https://opax.test/mcp', { method: 'POST', headers: { authorization: 'Bearer ' + token, accept: 'application/json, text/event-stream', 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'person_quotes', arguments: { person: 'Robin Example', topic: 'poker machines' } } }) }), mcpEnv, async () => { throw Error('Shared registry owns this data reader'); })).json();
    const out = rpc.result.structuredContent;
    assert.equal(out.person, 'Robin Example');
    assert.deepEqual(out.passages.map(p => [p.slug, p.excerpt]), [['speech-4', turn], ['speech-1', turn]]);
    assert.match(JSON.stringify(reads[0].body.filter_expression), /Robin Example/);
    assert.ok(!JSON.stringify(out).includes('Casey Sample'));
    assert.ok(!JSON.stringify(out).includes('words that are not in the record'));
  } finally { globalThis.fetch = priorFetch; }
});
