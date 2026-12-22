import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { JSDOM } from 'jsdom';

const read = name => readFileSync(new URL(`../public/${name}`, import.meta.url), 'utf8');
const app = read('app.js');
const sync = app.slice(app.indexOf('function syncSearchReadBar()'), app.indexOf('\nfunction setSearchReadMode('));

function searchPager() {
  const html = read('index.html');
  const { window } = new JSDOM(html.slice(html.indexOf('<section id="panel-search"'), html.indexOf('</nav>', html.indexOf('<nav id="search-pager"')) + 6));
  const { document } = window;
  const $ = id => document.getElementById(id);
  const list = $('search-results'), bar = $('results-bar'), scrolls = [];
  $('panel-search').hidden = bar.hidden = false;
  list.getClientRects = () => [{}];
  list.getBoundingClientRect = () => ({ top: 180 });
  for (const el of [list, bar]) el.scrollIntoView = () => scrolls.push(el.id);
  const lastSearch = { page: 1, pageCount: 3, results: [{}] };
  const code = app.slice(app.indexOf('const PAGER_SLOTS'), app.indexOf('// --- empty record'));
  let pending;
  const pager = runInNewContext(code + ';({renderPager, scrollToResults})', {
    window, document, $, lastSearch, matchMedia: () => ({ matches: false }),
    searchHash: (_q, _filters, page) => page,
    goRoute: (page, { searchPagerFocus }) => { pending = { page, searchPagerFocus }; },
  });
  pager.renderPager();
  function start(button) {
    button.focus();
    button.click();
  }
  function finish() {
    lastSearch.page = pending.page;
    list.innerHTML = '<li><a href="/doc/first">First record</a></li>';
    if (pager.renderPager(pending.searchPagerFocus)) pager.scrollToResults();
  }
  return { $, list, document, start, finish, scrolls };
}

test('page turns land on the named result list, including a newly disabled Next or Previous', () => {
  const { $, list, document, start, finish, scrolls } = searchPager();
  assert.equal(list.getAttribute('tabindex'), '-1');
  assert.equal(list.getAttribute('aria-labelledby'), 'results-count');
  assert.equal(list.getAttribute('aria-describedby'), 'pager-where');
  for (const [selector, page] of [['[data-page="2"]', 2], ['#pager-next', 3], ['#pager-prev', 2], ['#pager-prev', 1]]) {
    start(document.querySelector(selector));
    finish();
    assert.equal(document.activeElement, list);
    assert.equal($('pager-where').textContent, `Page ${page} of 3`);
    assert.equal(scrolls.pop(), 'results-bar');
    list.innerHTML = '<li>Delayed brief</li>';
    assert.equal(document.activeElement, list);
  }
});

test('a delayed page respects a reader who moved to another control or left search', () => {
  const { $, document, start, finish, scrolls } = searchPager();
  start($('pager-next'));
  $('search-input').focus();
  finish();
  assert.equal(document.activeElement, $('search-input'));
  start($('pager-next'));
  $('panel-search').hidden = true;
  finish();
  assert.deepEqual(scrolls, []);
});

test('a tall summary keeps the first record in view when paging', () => {
  const { $, list, start, finish, scrolls } = searchPager();
  list.getBoundingClientRect = () => ({ top: 1100 });
  start($('pager-next'));
  finish();
  assert.deepEqual(scrolls, ['search-results']);
});

test('brief availability is the Briefs toggle\'s own hint, not part of the count line', () => {
  const html = read('index.html');
  const summary = html.slice(html.indexOf('class="results-summary"'), html.indexOf('class="results-actions"'));
  assert.ok(!summary.includes('id="search-brief-status"'), 'the count line says only the count');
  const readbar = html.slice(html.indexOf('id="search-readbar"'), html.indexOf('id="search-sort-picker"'));
  assert.ok(readbar.indexOf('id="search-read-briefs"') < readbar.indexOf('id="search-brief-status"'));
  assert.match(readbar, /id="search-read-briefs"[^>]*aria-describedby="search-brief-status"/);
});

test('shared segments preserve whole labels and their intrinsic width', () => {
  const rule = read('ui-controls.css').match(/\.ui-segmented > \.ui-button\s*\{([^}]+)\}/)[1];
  assert.match(rule, /white-space:\s*nowrap/);
  assert.match(rule, /overflow-wrap:\s*normal/);
  assert.match(rule, /word-break:\s*normal/);
  assert.match(rule, /min-width:\s*max-content/);
  assert.match(rule, /flex:\s*0 0 auto/);
});

function readBar({ results, briefs = {}, briefsLoading = false }) {
  const elements = Object.fromEntries(['search-readbar', 'search-read-passages', 'search-read-briefs', 'search-brief-status'].map(id => [id, {
    textContent: '', attributes: {}, setAttribute(key, value) { this.attributes[key] = value; },
  }]));
  const context = { $: id => elements[id], lastSearch: { results, briefs, briefsLoading }, searchReadMode: 'passages' };
  const render = runInNewContext(`${sync}; syncSearchReadBar`, context);
  return { elements, context, render };
}

test('switching modes keeps the summary identical, including partial or absent briefs', () => {
  for (const briefs of [{}, { a: 'A brief' }, { a: 'A brief', b: 'Another brief' }]) {
    const { elements, context, render } = readBar({ results: [{ resource: 'a' }, { resource: 'b' }], briefs });
    render();
    const summary = elements['search-brief-status'].textContent;
    const n = Object.keys(briefs).length;
    assert.match(summary, new RegExp(`^${n} ${n === 1 ? 'has a machine-written brief' : 'have machine-written briefs'};`));
    for (const mode of ['briefs', 'passages', 'briefs']) {
      context.searchReadMode = mode;
      render();
      assert.equal(elements['search-brief-status'].textContent, summary);
      assert.equal(elements['search-read-briefs'].attributes['aria-pressed'], String(mode === 'briefs'));
      assert.equal(elements['search-read-passages'].attributes['aria-pressed'], String(mode === 'passages'));
    }
  }
});

test('loading availability is mode-independent and catalog results omit it', () => {
  const { elements, context, render } = readBar({ results: [{ resource: 'a' }], briefsLoading: true });
  render();
  const loading = elements['search-brief-status'].textContent;
  assert.match(loading, /Checking available briefs/);
  context.searchReadMode = 'briefs';
  render();
  assert.equal(elements['search-brief-status'].textContent, loading);
  context.lastSearch.results = [{ href: '/money/grants' }];
  render();
  assert.equal(elements['search-readbar'].hidden, true);
  assert.equal(elements['search-brief-status'].textContent, '');
});
