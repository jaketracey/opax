import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import ts from 'typescript';

const read = file => readFileSync(new URL('../public/' + file, import.meta.url), 'utf8');
const app = ts.createSourceFile('app.js', read('app.js'), ts.ScriptTarget.Latest, true);
const directory = ['foldText', 'directoryHash', 'attachQuickSearch', 'renderDirectory']
  .map(name => app.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === name).getText(app))
  .join('\n');

// Exercise the actual directory and combobox together, including cached keyboard choices.
function mount(t, params = '', drafts = 9) {
  const { window } = new JSDOM('<main id="bill-body"></main>', { runScripts: 'outside-only' });
  t.after(() => window.close());
  const doc = window.document;
  const $ = id => doc.getElementById(id);
  const followed = [];
  Object.assign(window, {
    $, esc: String, SITE_ORIGIN: 'https://opax.test', DIR_CHUNK: 50, directoryPageCounts: new Map(),
    fineprintSourceHTML: () => '', replaceRoute: href => { window.route = href; }, syncPathMeta: () => {},
    goRoute: href => followed.push(href),
  });
  window.eval(read('quick-search.js'));
  window.eval('var activeDirectory, quickSearchSuggestions = OpaxQuickSearch.suggestions;\n' + directory);
  window.renderDirectory({
    mount: 'bill-body', kind: 'bill', title: 'Bills', params: new URLSearchParams(params),
    items: [
      ...Array.from({ length: drafts }, (_, i) => ({ name: 'Housing draft ' + i, status: 'lapsed' })),
      { name: 'Housing fund', status: 'passed', voted: true },
      { name: 'Public housing', status: 'passed' },
    ],
    filters: [
      { key: 'status', label: 'Status', options: [['passed', 'Passed'], ['lapsed', 'Lapsed']], test: (r, s) => r.status === s },
      { key: 'voted', check: true, label: 'Divided on', test: r => r.voted },
    ],
    sorts: [['name', 'Name', (a, b) => a.name.localeCompare(b.name)], ['reverse', 'Reverse', (a, b) => b.name.localeCompare(a.name)]],
    text: r => r.name + ' ' + r.status, name: r => r.name, href: r => '/bill/' + r.name,
    row: r => '<li>' + r.name + '</li>',
  });
  const input = $('dir-q');
  const panel = $('dir-sugg');
  const type = async value => {
    input.focus();
    input.value = value;
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 150));
  };
  const key = key => input.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  return { $, input, panel, type, key, followed, window, labels: () => [...panel.children].map(row => row.firstChild.textContent) };
}

test('apply all directory filters before the eight-name limit and open only a matching record', async t => {
  const { type, labels, key, followed, $ } = mount(t, 'status=passed&voted=1');
  await type('housing');
  assert.equal($('dir-list').textContent, 'Housing fund');
  assert.deepEqual(labels(), ['Housing fund']);
  key('ArrowDown');
  key('Enter');
  assert.deepEqual(followed, ['/bill/Housing fund']);
});

test('changing a filter retires cached choices even after tabbing out of the input', async t => {
  const { $, type, key, input, panel, window, labels, followed } = mount(t);
  await type('draft');
  assert.equal(labels().length, 8);
  key('ArrowDown');
  key('Tab');
  const filter = $('dir-controls').querySelector('[data-filter=status]');
  filter.focus();
  filter.value = 'passed';
  filter.dispatchEvent(new window.Event('change', { bubbles: true }));
  input.focus();
  await Promise.resolve();
  key('ArrowDown');
  assert.equal($('dir-empty').hidden, false);
  assert.equal(panel.hidden, true);
  assert.equal(input.hasAttribute('aria-activedescendant'), false);
  assert.equal(key('Enter'), true, 'the form handles Enter with no selection');
  assert.deepEqual(followed, []);
  $('dir-clear').click();
  assert.equal(input.value, '');
  assert.deepEqual(labels(), []);
});

test('restoring a directory URL replaces the old query and filters in both views', async t => {
  const { $, type, input, window, labels } = mount(t);
  await type('draft');
  input.blur();
  window.activeDirectory.setParams(new URLSearchParams('status=passed&q=housing'));
  input.focus();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal($('dir-list').children.length, 2);
  assert.deepEqual(labels(), ['Housing fund', 'Public housing']);
  await type('passed');
  assert.equal($('dir-list').children.length, 2, 'metadata still filters the directory');
  assert.deepEqual(labels(), [], 'suggestions match names only');
});

test('page links preserve active controls and restoring them replaces the displayed slice', t => {
  const { $, window } = mount(t, 'q=housing&status=lapsed&sort=reverse&page=2', 101);
  const text = () => [...$('dir-list').children].map(row => row.textContent);
  const expected = Array.from({ length: 101 }, (_, i) => 'Housing draft ' + i).sort((a, b) => b.localeCompare(a));
  assert.deepEqual(text(), expected.slice(50, 100));
  const prev = $('dir-pages').querySelector('[rel=prev]').getAttribute('href');
  const next = $('dir-pages').querySelector('[rel=next]').getAttribute('href');
  assert.equal(window.document.head.querySelector('[rel=next]').getAttribute('href'), next);
  assert.equal(prev, '/bills?q=housing&sort=reverse&status=lapsed');
  assert.equal(next, prev + '&page=3');
  const restore = query => window.activeDirectory.setParams(new URL(query, window.SITE_ORIGIN).searchParams);
  restore(next);
  assert.deepEqual(text(), expected.slice(100));
  assert.equal($('dir-pages').querySelector('[rel=next]'), null);
  assert.equal(window.document.head.querySelector('[rel=next]'), null);
  restore(prev);
  assert.deepEqual(text(), expected.slice(0, 50));
  assert.equal($('dir-pages').querySelector('[rel=prev]'), null);
  restore('?page=99999&status=passed');
  assert.equal(text().length, 2);
  assert.equal(window.route, '/bills?status=passed');
  assert.ok($('dir-pages').hidden);
});

test('leaving a directory releases its control IDs, page links and pending search', async t => {
  const { $, window, input } = mount(t, 'page=2', 103);
  input.value = 'draft';
  input.dispatchEvent(new window.Event('input'));
  window.activeDirectory.destroy();
  await new Promise(resolve => setTimeout(resolve, 160));
  assert.equal($('dir-list'), null);
  assert.equal(window.document.head.querySelector('link[rel=prev], link[rel=next]'), null);
  assert.equal(window.route, '/bills?page=2', 'a pending filter must not rewrite the next URL');
});

test('high page numbers clamp and editing search, filters or sort starts a new list at page one', async t => {
  const { $, window, type } = mount(t, 'page=99999', 103);
  assert.equal($('dir-list').children.length, 5);
  assert.equal(window.route, '/bills?page=3');
  await type('housing');
  assert.equal(window.route, '/bills?q=housing');
  for (const [selector, value] of [['#dir-sort', 'reverse'], ['[data-filter=status]', 'lapsed'], ['[data-filter=voted]', true]]) {
    window.activeDirectory.setParams(new URLSearchParams('page=2'));
    const control = window.document.querySelector(selector);
    if (control.type === 'checkbox') control.checked = value;
    else control.value = value;
    control.dispatchEvent(new window.Event('change', { bubbles: true }));
    assert.doesNotMatch(window.route, /page=/);
  }
});
