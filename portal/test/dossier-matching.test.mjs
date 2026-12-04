// The Ask dossier against the real registers in ../public, through the real tools: every record must be the
// subject's own, reads stay bounded, and the public MCP does not answer for it. No stubs, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const built = await build({ stdin: { contents: "export {callTool,getTool} from './src/tools/index';export {sameName,mentions,only,single,counted,BRIEF_READS} from './src/tools/brief-common';export {communityMcp} from './src/community-mcp';",
  resolveDir: new URL('../', import.meta.url).pathname, loader: 'ts' }, bundle: true, write: false, platform: 'node', format: 'esm', logLevel: 'silent' });
const api = await import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64'));
const savedFetch = globalThis.fetch;
globalThis.fetch = async () => { throw Error('Dossier matching tests must not make network requests'); };
test.after(() => { globalThis.fetch = savedFetch; });

const cache = new Map();
/** A fresh env that counts the published files it is asked for. The corpus and the tables are not bound, as in any offline test. */
function world() {
  const paths = [];
  const asset = async path => {
    paths.push(path);
    if (!cache.has(path)) cache.set(path, await readFile(new URL('../public' + path.split('?')[0], import.meta.url), 'utf8').then(JSON.parse, e => { if (e.code === 'ENOENT') return null; throw e; }));
    return structuredClone(cache.get(path));
  };
  return { env: { asset, origin: 'https://opax.com.au' }, paths };
}
async function dossier(subject, kind) {
  const w = world(), out = await api.callTool(w.env, 'dossier', { subject, kind }, true);
  assert.equal(out.error, undefined, JSON.stringify(out).slice(0, 300));
  return { out, paths: w.paths, text: out.citations.map(c => c.text).join('\n'), sources: out.rows.map(r => r.source) };
}

test('a name is the subject\'s own, or its own with more words; letters inside another name are someone else', () => {
  for (const [value, names, exact, want] of [
    ['ANZ Banking Group Limited', ['ANZ'], false, true], ['ANZ', ['ANZ'], false, true], ['anz pty ltd', ['ANZ'], true, true],
    ['Allianz Australia Limited', ['ANZ'], false, false], ['FAMANZ Pty Ltd', ['ANZ'], false, false], ['Paula Gelo, Executive Director – ANZ,', ['ANZ'], false, false], ['ANZAC Day Trust', ['ANZ'], false, false],
    ['Woodside Energy Ltd', ['Woodside'], false, true], ['Woodside Energy Ltd', ['Woodside'], true, false],
    ['Vanguard Health', ['Health', 'Department of Health, Disability and Ageing'], true, false], ['Department of Health, Disability and Ageing', ['Health', 'Department of Health, Disability and Ageing'], true, true],
    ['The Department of Defence', ['Department of Defence'], true, true], ['', ['ANZ'], false, false], [null, ['ANZ'], false, false], ['ANZ', [''], false, false],
  ]) assert.equal(api.sameName(value, names, exact), want, `${value} / ${names} / ${exact}`);
  for (const [text, names, want] of [
    ['Savings · ANZ Plus', ['ANZ'], true], ['Home loan · ANZ Bank', ['ANZ'], true], ['1 ticket -ANZAC Day Cup - hospitality', ['ANZ'], false], ['Allianz Stadium', ['ANZ'], false],
    ['Estimates: the CSIRO appeared', ['CSIRO'], true], ['questions to Thales Australia.', ['Thales Australia'], true], ['Thales Australian', ['Thales Australia'], false], ['', ['ANZ'], false],
  ]) assert.equal(api.mentions(text, names), want, text);
});

test('records and rows that pair are kept one by one; where they do not pair, the section is kept only if every row is the subject\'s', () => {
  const cite = text => ({ kind: 'record', text, url: 'https://opax.com.au/x' }), is = row => api.sameName(row.name, ['ANZ']);
  const paired = api.only({ rows: [{ name: 'Allianz' }, { name: 'ANZ Bank' }], total: 9, citations: [{ kind: 'count', text: '9 match ANZ', url: 'https://opax.com.au/x' }, cite('Allianz record'), cite('ANZ record')], notes: [] }, is);
  assert.deepEqual([paired.rows, paired.citations.map(c => c.text), paired.total], [[{ name: 'ANZ Bank' }], ['ANZ record'], undefined], 'the count of the wider search goes too');
  const loose = { rows: [{ name: 'ANZ Bank' }], citations: [cite('a'), cite('b'), cite('c')], notes: [] };
  assert.equal(api.only(loose, is).citations.length, 3);
  assert.deepEqual(api.only({ ...loose, rows: [{ name: 'ANZ Bank' }, { name: 'Allianz' }] }, is).citations, []);
  assert.deepEqual(api.only({ ...loose, rows: [] }, is).citations, []);
  assert.deepEqual(api.single({ rows: [{ body: 'A' }, { body: 'B' }], citations: [cite('a'), cite('b')], notes: [] }, r => r.body).citations, []);
  assert.equal(api.single({ rows: [{ body: 'A' }, { body: 'A' }], citations: [cite('a'), cite('b')], notes: [] }, r => r.body).citations.length, 2);
});

test('organisation ANZ: no Allianz, FAMANZ or ANZAC record is listed under it', async () => {
  // The registers themselves do match those names on the letters "anz": this is what the brief must leave out.
  const raw = await Promise.all([['access_registers', { register: 'lobbyists', client: 'ANZ', limit: 8 }], ['access_registers', { register: 'meetings', organisation: 'ANZ', limit: 8 }], ['annual_reports', { view: 'suppliers', organisation: 'ANZ', limit: 8 }]]
    .map(([name, args]) => api.callTool(world().env, name, args, true)));
  assert.match(raw.flatMap(r => r.citations.map(c => c.text)).join('\n'), /Allianz[\s\S]*FAMANZ|FAMANZ[\s\S]*Allianz/, 'the fixture data still holds the namesakes');
  const { out, text, sources } = await dossier('ANZ', 'organisation');
  assert.doesNotMatch(text, /Allianz|FAMANZ|ANZAC|Paula Gelo/i);
  assert.ok(out.citations.length > 0 && out.citations.every(c => /\bANZ\b/.test(c.text)), text);
  assert.ok(sources.includes('Receipts disclosed by parties from this name'));
  for (const gone of ['Lobbyists registered for it as a client', 'Ministerial diary meetings', 'Paid by agencies, per their annual reports']) assert.ok(out.no_records.includes(gone) && !sources.includes(gone), gone);
  // Members' declarations are not searched by the brief at all; it names the tool that does.
  assert.ok(!sources.some(s => /declared interests/i.test(s)));
  assert.deepEqual(out.also, [{ source: 'Members\' declared interests naming it', tool: 'declared_interests', arguments: { query: 'ANZ' } }]);
});

test('organisation Woodside and Thales Australia: every record names the subject at the start of its own name', async () => {
  const woodside = await dossier('Woodside', 'organisation');
  assert.doesNotMatch(woodside.text, /Woodside Defence Families|HILLS & SURROUNDS/i);
  assert.equal(woodside.out.identity, undefined, 'no supplier is exactly "Woodside", so no identity is assumed');
  assert.ok(woodside.out.citations.every(c => /^Woodside Energy|with Woodside Energy,/.test(c.text)), woodside.text);
  const thales = await dossier('Thales Australia', 'organisation');
  assert.equal(thales.out.identity.abn, '66008642751');
  assert.doesNotMatch(thales.text, /Thales Cyber Services|ADI MUNITIONS|THALES DIS/i, 'other Thales companies are not the subject');
  assert.ok(thales.sources.includes('Commonwealth contracts received (AusTender)') && thales.sources.includes('Party receipts linked to the supplier identity'));
});

test('body Health: no other organisation\'s meetings, and no report that only contains the word', async () => {
  const raw = await api.callTool(world().env, 'access_registers', { register: 'meetings', organisation: 'Health', limit: 8 }, true);
  assert.ok(raw.rows.length > 0 && raw.rows.every(r => !/^health$/i.test(r.organisation)), 'the meetings register matches other organisations on the word');
  const { out, text, sources } = await dossier('Health', 'body');
  assert.ok(!sources.includes('Ministerial diary meetings') && out.no_records.includes('Ministerial diary meetings'));
  assert.ok(!sources.includes('Integrity commission reports naming it') && !sources.includes('State or territory annual report figures'));
  assert.doesNotMatch(text, /Vanguard|ACON|Health Support Services|Health Promotion Foundation|Albury Wodonga/i);
  // What stays is the one department the contract and annual report registers resolve the name to, under its own name.
  assert.ok(out.citations.every(c => /Department of Health/.test(c.text)), text);
});

test('body Department of Defence: figures, head\'s pay, suppliers and contracts, each naming the department', async () => {
  const { out, sources } = await dossier('Department of Defence', 'body');
  assert.deepEqual(sources, ['Annual report: spending and staff', 'Annual report: pay of the head of the body', 'Annual report: organisations it paid', 'Contracts and largest suppliers (AusTender)']);
  assert.ok(out.citations.every(c => /Department of Defence/.test(c.text)));
  assert.equal(out.identity.name, 'Department of Defence');
  assert.ok(out.citations.every(c => !('remuneration' in c)));
});

test('a former member gets no party donors and no seat grants; a sitting member gets the party\'s, marked as the party\'s', async () => {
  const abbott = await dossier('Tony Abbott', 'person');
  assert.equal(abbott.out.seats[0].electorate, 'Warringah');
  assert.ok(!abbott.sources.some(s => /party|electorate/i.test(s)), abbott.sources.join('; '));
  assert.ok(![...abbott.out.no_records, ...abbott.out.unavailable].some(s => /party|electorate/i.test(s)), 'not read at all');
  assert.doesNotMatch(abbott.text, /disclosed donations to|grant recorded in the electorate/);
  const wong = await dossier('Penny Wong', 'person');
  const party = wong.out.rows.find(r => r.source === 'Largest disclosed donors to their party (Labor)');
  assert.ok(party && wong.out.citations.filter(c => /donations to Labor/.test(c.text)).every(c => c.text.endsWith('(a receipt of the party, not of Penny Wong)')));
  assert.ok(wong.out.citations.slice(1).filter(c => !/donations to Labor/.test(c.text)).every(c => /Penny Wong/.test(c.text)), wong.text);
});

test('one dossier reads at most 50 published files, each once', async () => {
  for (const [subject, kind] of [['Qantas', 'organisation'], ['Tony Abbott', 'person'], ['Anthony Albanese', 'person'], ['Penny Wong', 'person'], ['Department of Defence', 'body'], ['Health', 'body']]) {
    const { paths } = await dossier(subject, kind);
    assert.equal(new Set(paths).size, paths.length, `${subject}: a file is read twice`);
    assert.ok(paths.length <= api.BRIEF_READS, `${subject}: ${paths.length} reads`);
    assert.ok(paths.filter(p => p.startsWith('/interests/')).length <= 2 && paths.filter(p => p.startsWith('/divisions/division-')).length <= 30, subject);
  }
});

test('a reader past its share fails instead of reading on, and a shared file is read once', async () => {
  let n = 0;
  const env = api.counted({ origin: 'https://opax.com.au', asset: async path => { n++; return { path }; } });
  const a = api.counted(env, 2), b = api.counted(env, 2);
  assert.deepEqual(await Promise.all([a.asset('/one.json'), b.asset('/one.json'), a.asset('/two.json')]), [{ path: '/one.json' }, { path: '/one.json' }, { path: '/two.json' }]);
  assert.equal(n, 2);
  await assert.rejects(a.asset('/three.json'), /read limit/);
  assert.deepEqual(await b.asset('/three.json'), { path: '/three.json' }, 'another section still has its own share');
  const greedy = api.counted(env, 1000);
  for (let i = 0; i < api.BRIEF_READS - 3; i++) await greedy.asset(`/more-${i}.json`);
  await assert.rejects(greedy.asset('/over.json'), /read limit/);
  assert.equal(n, api.BRIEF_READS);
});

test('the public MCP does not list or answer for dossier, on /mcp or /mcp/member', async () => {
  assert.equal(api.getTool('dossier').askOnly, true);
  const token = 'opax_' + 'A'.repeat(43);
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))].map(v => v.toString(16).padStart(2, '0')).join('');
  const w = world();
  const ASSETS = { async fetch(req) { const data = await w.env.asset(new URL(req.url).pathname); return data === null ? new Response('missing', { status: 404 }) : Response.json(data); } };
  const worker = { COMMUNITY_ENABLED: 'true', COMMUNITY_ORIGIN: 'https://opax.com.au', TABLE_DB: {}, ASSETS,
    COMMUNITY_DB: { prepare(sql) { let args; return { bind(...values) { args = values; return this; },
      async first() { if (sql.startsWith('SELECT m.')) return args[0] === hash ? { id: 'fixture-member', key_id: 'fixture-key' } : null; if (sql.startsWith('INSERT INTO community_limits')) return { hits: 1 }; throw Error('Unexpected SQL'); },
      async run() { return { success: true }; } }; } } };
  for (const path of ['/mcp', '/mcp/member']) {
    const send = async (method, params = {}) => {
      const response = await api.communityMcp(new Request('https://opax.com.au' + path, { method: 'POST', headers: { authorization: 'Bearer ' + token, accept: 'application/json, text/event-stream', 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }), worker, async () => { throw Error('no search'); });
      assert.equal(response.status, 200);
      return response.json();
    };
    const listed = (await send('tools/list')).result.tools.map(t => t.name);
    assert.ok(listed.length > 0 && !listed.includes('dossier'), path);
    // A registry tool that is not Ask-only still answers by its own name (find_people); dossier does not, with good or bad arguments.
    w.paths.length = 0;
    for (const args of [{ subject: 'Penny Wong', kind: 'person' }, { subject: 'Penny Wong' }, {}]) {
      const reply = await send('tools/call', { name: 'dossier', arguments: args }), body = JSON.stringify(reply);
      assert.ok(reply.error || reply.result?.isError === true, body.slice(0, 300));
      assert.doesNotMatch(body, /Penny Wong \(Labor\)|person_overview|subject must|kind must|Required: subject|former tool name/i, 'no record, no schema hint and no deprecation notice');
      assert.match(body, /not found|unknown tool|no tool/i, body.slice(0, 300));
    }
    assert.deepEqual(w.paths, [], 'nothing is read for it');
    const real = await send('tools/call', { name: 'find_people', arguments: { name: 'Penny Wong' } });
    assert.equal(real.result.isError, false, JSON.stringify(real).slice(0, 300));
    const guide = await send('tools/call', { name: 'register_guide', arguments: { register: 'dossier' } });
    assert.equal(guide.result.isError, true);
    const viaRegister = await send('tools/call', { name: 'query_register', arguments: { register: 'dossier', arguments: { subject: 'Penny Wong', kind: 'person' } } });
    assert.ok(viaRegister.error || viaRegister.result.isError === true);
  }
});
