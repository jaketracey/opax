import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const read = file => readFileSync(new URL('../public/' + file, import.meta.url), 'utf8');
const script = read('quick-search.js');
const shell = read('index.html');

async function search(t, field) {
  const { window } = new JSDOM(shell, { runScripts: 'outside-only' });
  t.after(() => window.close());
  const { document } = window;
  const input = document.getElementById(field + '-q');
  const panel = document.getElementById(field + '-sugg');
  const followed = [], scrolled = [];
  window.Element.prototype.scrollIntoView = function () { scrolled.push(this.id); };
  window.fetch = async () => ({ ok: true, json: async () => ({ results: [
    { kind: 'agency', title: 'Housing Agency', href: '/subject/agency/housing' },
    { kind: 'speech', title: 'Housing measures', slug: 'housing-measures' },
  ] }) });
  window.eval(script);
  const api = window.OpaxQuickSearch;
  api.attach(input, panel, { idPrefix: field, source: api.suggestions, navigate: href => followed.push(href),
    searchHref: q => '/ask?view=search&q=' + q });
  if (field === 'mast') document.getElementById('header-search-open').click();
  else { document.getElementById('nav-drawer').open = true; input.focus(); }
  input.value = 'housing';
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  await new Promise(resolve => window.setTimeout(resolve, 160));
  assert.equal(panel.children.length, 3);
  const key = (key, more = {}) => input.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more }));
  return { window, input, panel, followed, scrolled, key };
}

test('starting a swipe over a result never opens it, a completed click opens it once', async t => {
  const { window, panel, input, followed } = await search(t, 'drawer');
  const row = panel.children[1];
  for (const type of ['pointerdown', 'pointermove', 'pointercancel']) {
    row.dispatchEvent(new window.PointerEvent(type, { bubbles: true, pointerType: 'touch' }));
  }
  assert.deepEqual(followed, []);
  assert.equal(panel.hidden, false);
  assert.equal(input.value, 'housing');
  row.click(); // Includes activation by assistive technology without a pointer.
  assert.deepEqual(followed, ['/subject/agency/housing']);
  assert.equal(panel.hidden, true);
  input.focus();
  assert.equal(panel.hidden, true, 'cleared search does not reopen old results');
});

test('arrow keys keep the highlighted result visible, wrap and open that exact result', async t => {
  const { window, input, panel, followed, scrolled, key } = await search(t, 'mast');
  const last = panel.lastElementChild;
  for (const [direction, index] of [['ArrowUp', 2], ['ArrowDown', 0], ['ArrowUp', 2]]) {
    assert.equal(key(direction), false);
    assert.equal(input.getAttribute('aria-activedescendant'), 'mast-opt-' + index);
    assert.equal(panel.querySelector('[aria-selected="true"]'), panel.children[index]);
    assert.equal(panel.querySelector('.ms-active'), panel.children[index]);
    assert.equal(scrolled.at(-1), panel.children[index].id);
    assert.equal(window.document.activeElement, input);
  }
  assert.equal(panel.lastElementChild, last, 'moving the highlight keeps the option nodes alive');
  key('Enter');
  assert.deepEqual(followed, ['/doc/housing-measures']);
  assert.equal(input.hasAttribute('aria-activedescendant'), false);
});

test('composition, dismissal and tabbing out do not select a record', async t => {
  const { panel, input, followed, key } = await search(t, 'drawer');
  assert.ok([...panel.children].every(row => row.tabIndex === -1));
  key('ArrowDown');
  assert.equal(key('Enter', { isComposing: true }), true);
  assert.equal(key('Escape'), false);
  assert.equal(panel.hidden, true);
  assert.equal(input.hasAttribute('aria-activedescendant'), false);
  assert.equal(panel.querySelector('[aria-selected="true"]'), null);
  assert.equal(input.value, 'housing');
  key('ArrowUp');
  assert.equal(panel.hidden, false);
  assert.equal(key('Tab'), true);
  assert.equal(panel.hidden, true);
  assert.deepEqual(followed, []);
});

test('reopening header search resumes a query dismissed before the debounce', async t => {
  const { window, input, panel, key, followed } = await search(t, 'mast');
  const toggle = window.document.getElementById('header-search-open');
  const fetch = window.fetch;
  const queries = [];
  window.fetch = url => { queries.push(url); return fetch(); };
  input.value = 'Housing';
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  key('Escape');
  assert.equal(panel.hidden, true);
  assert.equal(queries.length, 0);
  toggle.click();
  await new Promise(resolve => window.setTimeout(resolve, 160));
  assert.equal(input.value, 'Housing');
  assert.equal(input.getAttribute('aria-expanded'), 'true');
  assert.equal(panel.children.length, 3);
  key('Escape');
  toggle.click();
  assert.deepEqual(queries, ['/api/suggest?q=Housing'], 'completed results are reused');
  key('ArrowDown');
  key('ArrowDown');
  key('Enter');
  assert.deepEqual(followed, ['/subject/agency/housing']);
});

test('returning to an interrupted drawer search replaces the fallback and ignores late results', async t => {
  const { window, input, panel, followed } = await search(t, 'drawer');
  const fetch = window.fetch;
  const requests = [];
  window.fetch = (url, { signal }) => new Promise(resolve => requests.push({ signal, resolve }));
  input.value = 'housing agency';
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  await new Promise(resolve => window.setTimeout(resolve, 160));
  assert.equal(panel.children.length, 1);
  window.document.body.dispatchEvent(new window.PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
  input.blur();
  assert.equal(requests[0].signal.aborted, true);
  input.focus();
  assert.equal(requests.length, 2);
  requests[1].resolve(await fetch());
  await new Promise(resolve => setImmediate(resolve));
  requests[0].resolve({ ok: true, json: async () => ({ results: [] }) });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(panel.hidden, false);
  assert.equal(panel.children.length, 3);
  panel.children[1].click();
  assert.deepEqual(followed, ['/subject/agency/housing']);
});
