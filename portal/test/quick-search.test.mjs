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
