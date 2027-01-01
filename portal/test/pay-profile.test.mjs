import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {workerFetch} from './helpers/worker-fetch.mjs';
import {personUrl} from '../public/party-page.js';
import {payPersonRecord} from '../src/pay-records.mjs';

const bundle = await build({
  stdin: {contents: "export {tool} from './src/tools/pay'; export {paidAnswer} from './src/ask-pay'",
    resolveDir: new URL('..', import.meta.url).pathname},
  bundle: true, write: false, platform: 'node', format: 'esm',
});
const {tool, paidAnswer} = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const pay = JSON.parse(readFileSync(new URL('../public/pay.json', import.meta.url)));
const env = {asset: async path => path === '/pay.json' ? pay : null, origin: 'https://opax.test'};
const ask = question => paidAnswer({question}, {fetch: async () => Response.json(pay)});

test('salary search and register citations keep an exact published profile', async () => {
  const name = 'Penny Wong';
  const href = '/subject/person/penny-wong#person-pay';
  assert.equal(payPersonRecord(pay, pay.names['penny wong']).href, href);
  assert.equal((await tool.handler(env, {person: name})).citations[0].url, env.origin + href);
  assert.equal((await ask('How much does Penny Wong earn?')).pay_next[0].href, href);
});

test('the directory and folded-only aliases give way to exact Handbook records', async () => {
  assert.equal(personUrl('Robert Simms'), '/subject/person/ra-simms');
  for (const id of ['325235', '170166', '009D2']) {
    const {name, now, peak} = pay.people[id];
    const href = '/pay-record/' + id;
    assert.equal(payPersonRecord(pay, id).href, href);
    const result = await tool.handler(env, {person: name});
    assert.equal(result.citations[0].url, env.origin + href);
    assert.equal(result.citations[0].value, now?.salary ?? peak.salary);
    assert.equal((await ask('How much was ' + name + ' paid?')).pay_next[0].href, href);
  }
  const compared = await ask('Who was paid more, Sarah Courtney or Robert Simms?');
  for (const id of ['325235', '170166']) {
    assert.ok(compared.sources.some(source => source.href === '/pay-record/' + id && source.snippet.includes(pay.people[id].name)));
  }
});

test('salary pages render with no script, inclusive dates and the relevant base instruments', async () => {
  const asOf = new Date(pay.meta.as_of).toLocaleDateString('en-AU', {day:'numeric', month:'long', year:'numeric', timeZone:'UTC'});
  const firstEstimate = '$' + pay.people['325235'].by_year[0][1].toLocaleString('en-AU');
  for (const [id, expected] of [
    ['325235', ['Sarah Courtney', '26 November 2026', asOf, '2026–27', firstEstimate, 'F2025L00713']],
    ['170166', ['Robert Simms', '22 September 2015', '2 July 2016', '$199,040', '2015–16', '$152,824', 'F2013L01090', 'F2015L01973']],
  ]) {
    const response = await workerFetch('/pay-record/' + id);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-robots-tag'), 'noindex');
    const html = await response.text();
    assert.doesNotMatch(html, /An association does not prove influence/);
    assert.doesNotMatch(html, /src="\/(?:spa-entry|spa-shell|app)\.js/);
    for (const text of [...expected, 'entitlement', 'handbook.aph.gov.au', 'remtribunal.gov.au', '/pay.json']) assert.ok(html.includes(text), text);
    if (id === '170166') assert.doesNotMatch(html, /3 July 2016/);
  }
});

test('missing or invalid Handbook IDs cannot resolve another record', async () => {
  for (const path of ['/pay-record/UNKNOWN','/pay-record/__proto__','/pay-record/170166/325235','/pay-record/009d2']) {
    const response = await workerFetch(path);
    assert.equal(response.status, 404, path);
    assert.equal(response.headers.get('x-robots-tag'), 'noindex');
    assert.doesNotMatch(await response.text(), /Robert Simms|Sarah Courtney/);
  }
});
