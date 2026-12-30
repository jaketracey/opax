import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';

const built = await build({
  stdin: {contents: "export {tool} from './src/tools/pay'; export {paidAnswer} from './src/ask-pay'",
    resolveDir: new URL('..', import.meta.url).pathname},
  bundle: true, write: false, platform: 'node', format: 'esm',
});
const {tool, paidAnswer} = await import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64'));
const pay = JSON.parse(readFileSync(new URL('../public/pay.json', import.meta.url)));
const env = {asset: async path => path === '/pay.json' ? pay : null, origin: 'https://opax.com.au'};
const ask = question => paidAnswer({question}, {fetch: async req => Response.json(await env.asset(new URL(req.url).pathname))});
const lookup = (office, extras = {}) => tool.handler(env, {office, as_of: '2025-01-14', limit: 15, ...extras});

test('dated office lookups keep deputies, assistants, shadow offices and panels distinct in either order', async () => {
  for (const [office, name] of [
    ['Prime Minister', 'Anthony Albanese'], ['Deputy Prime Minister', 'Richard Marles'],
    ['Treasurer', 'Jim Chalmers'], ['Assistant Treasurer', 'Stephen Jones'],
    ['Shadow Treasurer', 'Angus Taylor'], ['Shadow Assistant Treasurer', 'Luke Howarth'],
    ['Speaker', 'Milton Dick'], ['Deputy Speaker', 'Sharon Claydon'], ['Second Deputy Speaker', 'Ian Goodenough'],
    ['President of the Senate', 'Sue Lines'], ['Leader of the Opposition', 'Peter Dutton'],
    ['Leader of the House', 'Tony Burke'], ['Minister for Foreign Affairs', 'Penny Wong'],
  ]) {
    for (const order of ['asc', 'desc']) {
      const result = await lookup(office, {order});
      assert.deepEqual(result.rows.map(r => r.name), [name], office);
      assert.equal(result.citations[0].value, result.rows[0].salary);
    }
  }
});

test('a missing historical portfolio cannot select its shadow, an assistant or a present holder', async () => {
  for (const as_of of ['2025-01-14', '2025-08-01']) {
    const result = await lookup('Minister for Defence', {as_of});
    assert.deepEqual(result.rows, []);
    assert.equal(result.coverage.matched, false);
    assert.ok(result.citations.every(c => c.value === undefined));
  }
  const now = await tool.handler(env, {office: 'Minister for Defence'});
  const expected = pay.current.filter(p => p.roles?.includes('Minister for Defence'));
  assert.deepEqual(now.rows.map(r => r.name), expected.map(r => r.name));
  const snapshot = await lookup('Minister for Defence', {as_of: pay.meta.as_of});
  assert.deepEqual(snapshot.rows.map(r => r.name), expected.map(r => r.name));
});

test('Cabinet annotations identify a rank and preserve both the portfolio and shadow notice', async () => {
  const cabinet = await lookup('Cabinet Minister');
  assert.ok(cabinet.rows.length > 1);
  assert.ok(cabinet.rows.every(r => r.post.endsWith('(Cabinet)') || r.post === 'Cabinet Minister'));
  const shadow = await lookup('Shadow Cabinet Minister');
  assert.ok(shadow.rows.length > 1);
  assert.ok(shadow.rows.every(r => r.assumed));
  assert.ok(shadow.citations.every(c => c.text.includes('notice')));
  assert.equal((await lookup('Shadow Minister for Defence')).rows[0].name, 'Andrew Hastie');
});

test('Ask follows changes of shadow treasurer and base salary without crossing into Treasury', async () => {
  const {answer, coverage} = await ask('What was the salary of the Shadow Treasurer in 2025?');
  assert.equal(coverage.matched, true);
  assert.match(answer, /Angus Taylor: \$292,080 .*1 January 2025 to 27 May 2025/);
  assert.match(answer, /Ted O'Brien: \$292,080 .*28 May 2025 to 30 June 2025/);
  assert.match(answer, /Ted O'Brien: \$299,090 .*1 July 2025 to 31 December 2025/);
  assert.equal(answer.split('\n\n').filter(p => p.includes('as Shadow Treasurer')).length, 3);
  assert.equal(answer.match(/if named in the Opposition Leader’s notice/g).length, 3);
  assert.doesNotMatch(answer, /Jim Chalmers|as Treasurer,/);
});

test('Ask recognises the office title before deriving any separate chamber constraint', async () => {
  for (const [title, name] of [
    ['Deputy Speaker', 'Sharon Claydon'], ['Second Deputy Speaker', 'Ian Goodenough'],
    ['President of the Senate', 'Sue Lines'], ['Speaker of the House of Representatives', 'Milton Dick'],
    ['Leader of the Opposition in the Senate', 'Simon Birmingham'], ['Leader of the House', 'Tony Burke'],
    ['Assistant Treasurer', 'Stephen Jones'], ['Shadow Assistant Treasurer', 'Luke Howarth'],
  ]) {
    const result = await ask('How much did the ' + title + ' earn in 2025?');
    assert.ok(result.answer.startsWith(name + ':'), title);
  }
  const restricted = await ask('Who was the highest paid senator in 2025?');
  assert.equal(restricted.coverage.matched, false);
});

test('Ask keeps a named portfolio distinct from other ministers of the same rank', async () => {
  const shadow = await ask('How much did the Shadow Minister for Defence earn in 2025?');
  assert.match(shadow.answer, /Andrew Hastie: .*Shadow Minister for Defence \(Shadow Cabinet\)/);
  assert.match(shadow.answer, /Angus Taylor: .*Shadow Minister for Defence \(Shadow Cabinet\)/);
  assert.doesNotMatch(shadow.answer, /Defence Industry/);
  const pasted = await ask('How much did the Shadow\tMinister for   Defence\u00a0 earn in 2025?');
  assert.equal(pasted.answer, shadow.answer);
  const absent = await ask('How much did the Assistant Minister for Unrecorded Affairs earn in 2025?');
  assert.equal(absent.coverage.matched, false);
  const active = await ask('How much does the Shadow Treasurer earn?');
  assert.ok(active.answer.includes('as Shadow Treasurer'));
  assert.match(active.answer, /if named in the Opposition Leader’s notice/);
});

test('each recorded office title can be looked up verbatim, including ranks and joint offices', async () => {
  for (const title of ['Shadow Treasurer (Shadow Cabinet)', 'Leader of the Government in the Senate, Minister for Foreign Affairs']) {
    const result = await lookup(title);
    assert.deepEqual(result.rows.map(r => r.post), [title]);
  }
});

test('each named current ministry portfolio returns only its recorded holders and their actual post rates', async () => {
  const titles = new Set(pay.current.flatMap(row => row.roles ?? []));
  // Cabinet is a rank shared by more people than the tool can return in one call.
  titles.delete('Cabinet Minister');
  assert.ok(titles.size > 10);
  for (const office of titles) {
    const {rows} = await tool.handler(env, {office, limit: 15});
    const expected = pay.current.filter(row => row.roles?.includes(office));
    const rates = ({name, post, salary}) => [name, post, salary];
    assert.deepEqual(rows.filter(row => row.name).map(rates), expected.map(rates), office);
  }
});
