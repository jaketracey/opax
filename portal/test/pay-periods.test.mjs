import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {build} from 'esbuild';
import {payPersonRecord} from '../src/pay-records.mjs';

const pay = JSON.parse(await readFile(new URL('../public/pay.json', import.meta.url), 'utf8'));
const {name, id} = pay.current[0];
const person = pay.people[id];
person.spells = [
  ['2023-12-01', '2024-01-01', 'Member of Parliament', 0, 123],
  ['2024-02-01', '2024-03-01', 'Member of Parliament', 0, 123],
  ['2024-03-01', '2024-03-02', 'Minister', 10, 135],
  ['2024-03-02', null, 'Member of Parliament', 0, 123],
];

test('the salary search record ends each post on its last paid day', () => {
  const {snippet} = payPersonRecord(pay, id);
  for (const period of ['2023-12-01 to 2023-12-31', '2024-02-01 to 2024-02-29', '2024-03-01', '2024-03-02 to now']) {
    assert.ok(snippet.includes(' ' + period + ': '), period);
  }
});

test('the profile shows inclusive salary periods, including a one-day post', async () => {
  const app = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
  const source = app.match(/async function renderPersonPay\(name, sections\) \{[\s\S]*?\n\}/)[0];
  const context = {
    currentSubjectKey: name, pendingAnchor: '', location: {hash: ''},
    document: {createElement: () => ({dataset: {}})},
    loadPay: async () => pay, payNameKey: value => value.toLowerCase(),
    payMoney: String, payAsPost: String, payYear: String, fmtMoney: String, esc: String,
    safeUrl: String, fmtDate: String, columnChart: () => '', sourceLineHTML: () => '',
  };
  runInNewContext(source, context);
  let slot;
  await context.renderPersonPay(name, {appendChild: section => { slot = section; }});
  assert.deepEqual([...slot.innerHTML.matchAll(/class="pay-when">([^<]+)/g)].map(match => match[1]), [
    '2024-03-02 to now', '2024-03-01', '2024-02-01 to 2024-02-29', '2023-12-01 to 2023-12-31',
  ]);
});

test('Ask gives the same inclusive dates as the profile and search', async () => {
  const bundle = await build({entryPoints: [new URL('../src/ask-pay.ts', import.meta.url).pathname],
    bundle: true, write: false, platform: 'node', format: 'esm'});
  const {paidAnswer} = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
  const {answer} = await paidAnswer({question: 'How much does ' + name + ' earn?'}, {fetch: async () => Response.json(pay)});
  const rows = answer.replaceAll('\u00a0', ' ').split('\n').filter(row => /^\| \d/.test(row));
  assert.deepEqual(rows.map(row => row.split(' | ')[0].slice(2)), [
    '1 Dec 2023 – 31 Dec 2023', '1 Feb 2024 – 29 Feb 2024', '1 Mar 2024', '2 Mar 2024 – now',
  ]);
});
