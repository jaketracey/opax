// The set-rate pay shortcut answers before any model turn. It keeps what it answers directly (a parliamentary office,
// the Secretary of a department) and leaves to research anything about who was paid what inside a body.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const compiled = await build({ stdin: { contents: "export {routedPayAnswer, bodiesNamed} from './src/ask-pay-route'; export {PAID_OVER_THRESHOLD} from './src/agentic-ask'; export {callTool} from './src/tools/index';", resolveDir: new URL('../', import.meta.url).pathname }, bundle: true, write: false, platform: 'node', format: 'esm' });
const api = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const savedFetch = globalThis.fetch;
globalThis.fetch = async () => { throw Error('Pay shortcut tests must not make network requests'); };
test.after(() => { globalThis.fetch = savedFetch; });
const cache = new Map();
const asset = async path => { if (!cache.has(path)) cache.set(path, await readFile(new URL('../public' + path, import.meta.url), 'utf8').then(JSON.parse, () => null)); return cache.get(path); };
const env = { asset, origin: 'https://opax.test' };
const shortcut = question => api.routedPayAnswer({ question }, env);

test('a question about who was paid what inside a named body goes to research', async () => {
  for (const question of ['Who at Australia Post was paid the most in 2019-20?', 'Who at CSIRO was paid the most?', 'Who was the highest paid person at the Department of Health in 2023-24?', 'Who is the highest paid at the Reserve Bank?',
    'What did the Australian Taxation Office pay its commissioner?', 'How much is the CEO of Australia Post paid?', 'Who earns the most at NBN Co?'])
    assert.equal(await shortcut(question), null, question);
  // The bodies are the ones the annual reports index names, by name or short name; an acronym matches as written.
  assert.ok((await api.bodiesNamed('Who at Australia Post was paid the most?', asset)).includes('Australian Postal Corporation'));
  assert.ok((await api.bodiesNamed('What does the ABC pay its presenters?', asset)).includes('Australian Broadcasting Corporation'));
  assert.deepEqual(await api.bodiesNamed('How do I learn my abc?', asset), []);
  assert.deepEqual(await api.bodiesNamed('How much is a backbencher paid?', asset), []);
});

test('executives, staff and employees are not a set rate', async () => {
  for (const question of ['How much do NBN Co executives earn?', 'How much do Treasury staff earn?', 'What are public servants paid?', 'How much are SES officers paid?', 'What are Defence employees paid?'])
    assert.equal(await shortcut(question), null, question);
});

test('a parliamentary office, or the Secretary of a department, is still answered directly', async () => {
  for (const [question, lead] of [['How much is the Prime Minister paid?', /^\*\*The Prime Minister is paid \$[\d,]+ a year/], ['How much do senators get paid?', /base salary is \$[\d,]+ a year/], ['How much is a backbencher paid?', /backbencher’s base salary is \$[\d,]+/],
    ['How much does the Secretary of the Department of Defence earn?', /^\*\*The Secretary of the Department of Defence is paid/], ['How much is the Secretary of Defence paid?', /^\*\*The Secretary of the Department of Defence is paid/],
    ['What does the Secretary of the Treasury earn?', /^\*\*The Secretary to the Treasury is paid/], ['How much is the Auditor-General paid?', /^\*\*The Auditor-General for Australia is paid/], ['What does the Commissioner of Taxation earn?', /^\*\*The Commissioner of Taxation is paid/],
    ['How much is a Cabinet minister paid?', /Cabinet minister is paid \$[\d,]+/], ['What is a minister paid?', /minister outside Cabinet is paid/], ['How much is an assistant minister paid?', /assistant minister/i],
    ['How much was the Treasurer paid in 2019?', /Treasurer/]]) {
    const out = await shortcut(question);
    assert.ok(out, question); assert.match(String(out.answer), lead, question);
  }
});

test('a pay threshold is read in every common wording', () => {
  for (const question of ['Who was paid >$1m at NBN Co?', 'Who is paid ≥ $500,000?', 'Who earns a million dollars or more?', 'Who is paid between $500,000 and $1 million at the ABC?', 'Who earns between 500k and 1m?',
    'Is the Secretary of Defence paid over $1 million?', 'How many public servants earn more than $1 million?', 'Which executives are on $1m+?', 'Who is paid $500,000 or more at Australia Post?', 'Which public servants earn over 800k?', 'Who earns more than a million dollars?'])
    assert.match(question, api.PAID_OVER_THRESHOLD, question);
  for (const question of ['How much is the Prime Minister paid?', 'How much does the Secretary of the Department of Defence earn?', 'Has MP pay risen more than inflation?', 'How much was the Treasurer paid between 2019 and 2022?', 'What is a backbencher paid?'])
    assert.doesNotMatch(question, api.PAID_OVER_THRESHOLD, question);
});

test('the left-out note counts one more body as a body', async () => {
  const index = await asset('/annual-reports/index.json');
  let seen = 0;
  for (const year of index.meta.counts.years) for (const min_total of [300_000, 400_000, 500_000, 600_000, 800_000, 1_000_000]) {
    const notes = (await api.callTool(env, 'annual_reports', { view: 'paid_over', year, min_total }, true)).notes.join(' ');
    assert.doesNotMatch(notes, /\b1 more bodies\b/, `${year} ${min_total}`);
    if (/; 1 more body\)/.test(notes)) seen++;
  }
  assert.ok(seen > 0, 'at least one year and threshold leaves exactly one more body unnamed');
});

test('a range ("between $500,000 and $1 million") lists and counts only the people inside it', async () => {
  const file = await asset('/annual-reports/remuneration-2024-25.json');
  const abc = file.rows.filter(r => r.kind === 'kmp' && file.tables[r.table_id].body === 'Australian Broadcasting Corporation');
  const inside = abc.filter(r => r.total >= 500_000 && r.total <= 1_000_000), above = abc.filter(r => r.total > 1_000_000);
  assert.ok(inside.length >= 2 && above.length >= 1, 'the ABC has people inside the range and above it');
  const listed = await api.callTool(env, 'annual_reports', { view: 'remuneration', body: 'ABC', year: '2024-25', min_total: 500_000, max_total: 1_000_000, limit: 8 }, true);
  assert.equal(listed.total, inside.length); assert.ok(listed.rows.every(r => r.total >= 500_000 && r.total <= 1_000_000));
  const counted = await api.callTool(env, 'annual_reports', { view: 'paid_over', body: 'ABC', year: '2024-25', min_total: 500_000, max_total: 1_000_000 }, true);
  assert.equal(counted.named, inside.length); assert.ok(counted.rows.every(r => r.total <= 1_000_000));
  assert.match(counted.citations[0].text, /with total remuneration between \$500,000 and \$1,000,000, at Australian Broadcasting Corporation\./);
  const open = await api.callTool(env, 'annual_reports', { view: 'paid_over', body: 'ABC', year: '2024-25', min_total: 500_000 }, true);
  assert.equal(open.named, inside.length + above.length); assert.match(open.citations[0].text, /with total remuneration of \$500,000 or more/);
  await assert.rejects(() => api.callTool(env, 'annual_reports', { view: 'paid_over', min_total: 1_000_000, max_total: 500_000 }, true));
  await assert.rejects(() => api.callTool(env, 'annual_reports', { view: 'remuneration', max_total: 500_000 }));
});

test('a named portfolio is one person\'s post, so the generic minister rate steps aside', async () => {
  // "What is the Minister for Health paid?" was answered "A minister outside Cabinet is paid $376,850"; the Health minister sits in Cabinet.
  for (const question of ['What is the Minister for Health paid?', 'How much is the Defence Minister paid?', 'How much does the Minister for Foreign Affairs earn?', 'What is the health minister paid?',
    'How much is the Shadow Minister for Health paid?', 'What does the Minister of Finance earn?', 'How much is the Assistant Minister for Defence paid?'])
    assert.equal(await shortcut(question), null, question);
  // Research finds the holder and the post's own rate: the pay tool names the minister and the Cabinet loading.
  const out = await api.callTool(env, 'parliamentary_pay', { office: 'Minister for Health' }, true);
  const holder = out.rows.find(r => /^Minister for Health/.test(String(r.post)));
  assert.ok(holder, 'the pay records name who holds the Health portfolio'); assert.match(String(holder.post), /\(Cabinet\)/);
  const outer = (await shortcut('What is a minister paid?')).answer.match(/\$([\d,]+)/)[1];
  assert.ok(out.citations.some(c => /Minister for Health/.test(c.text) && !c.text.includes('$' + outer)), 'the Cabinet post pays more than the outer-ministry rate');
});
