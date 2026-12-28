import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import {JSDOM} from 'jsdom';

const read = file => readFileSync(new URL('../public/' + file, import.meta.url), 'utf8');
const app = read('app.js');
function setup() {
  const {window} = new JSDOM(read('index.html'));
  const $ = id => window.document.getElementById(id);
  $('panel-stats').hidden = false;
  const ctx = {$, fmtDate: value => value, esc: value => value, liveStats: null,
    corpusManifest: JSON.parse(read('corpus.json'))};
  runInNewContext(app.slice(app.indexOf('function setupCollectionFilter()'), app.indexOf('async function renderEvidenceStats()'))
    + app.slice(app.indexOf('const STATS_PARLIAMENTS ='), app.indexOf("// The footer's one coverage line")), ctx);
  return {window, $, ctx};
}

test('directory filters compose, include closed source details and reset focus', () => {
  const {window, $, ctx} = setup();
  const query = $('collection-query'), category = $('collection-group');
  ctx.setupCollectionFilter();
  ctx.setupCollectionFilter();
  assert.equal(query.closest('.collection-controls').hidden, false);
  const entries = [...$('panel-stats').querySelectorAll('[data-coverage]')];
  const visible = () => entries.filter(r => !r.hidden);
  category.value = 'Official reports and inquiries';
  category.dispatchEvent(new window.Event('change'));
  query.value = '  ANNUAL   reports ';
  query.dispatchEvent(new window.Event('input'));
  assert.ok(visible().some(r => r.dataset.coverage === 'agency-annual'));
  assert.ok(visible().length < entries.length);
  query.value = 'no matching agency here';
  query.dispatchEvent(new window.Event('input'));
  assert.equal(visible().length, 0);
  assert.match($('collection-results').textContent, /No matching/);
  $('collection-clear').click();
  assert.equal(window.document.activeElement, query);
  assert.equal(visible().length, entries.length);
  query.value = 'austender';
  query.dispatchEvent(new window.Event('input'));
  assert.ok(visible().some(r => r.dataset.coverage === 'contracts'));
});

test('live figures include bill text and future record kinds, snapshot fallback is labelled', () => {
  const {$, ctx} = setup();
  ctx.renderSearchInventory();
  const caption = $('stats-kinds').closest('table').caption;
  assert.match(caption.textContent, /snapshot/);
  assert.match($('stats-kinds').textContent, /Bill text versions/);
  ctx.liveStats = {resources:12345, paragraphs:34567, kinds:{bill_text:72, newer_kind:53}, speeches_by_state:{vic:55, new_state:2}};
  ctx.renderSearchInventory();
  assert.match($('stats-intro').textContent, /12,345 documents and 34,567 passages/);
  assert.doesNotMatch(caption.textContent, /snapshot/);
  assert.match($('stats-kinds').textContent, /newer kind53/);
  assert.match($('stats-parliaments').textContent, /new state2/);
  ctx.liveStats = {resources:12345, kinds:null};
  ctx.renderSearchInventory();
  assert.match(caption.textContent, /snapshot/);
  assert.match($('stats-parliaments').textContent, /unavailable/);
});

test('the index distinguishes cached counts from current ones and clears superseded totals', () => {
  const {ctx, $} = setup();
  ctx.liveStats = {resources:12345, paragraphs:34567, stale:true, kinds:{speech:20}};
  ctx.renderSearchInventory();
  assert.match($('stats-intro').textContent, /cached/i);
  assert.match($('stats-live').textContent, /updating/i);
  ctx.liveStats = {resources:23456, paragraphs:35678, kinds:{speech:30}, speeches_by_state:{vic:30}};
  ctx.renderSearchInventory();
  assert.match($('stats-intro').textContent, /23,456 documents/);
  assert.doesNotMatch($('stats-live').textContent, /five minutes|updating/i);
  ctx.liveStats = {resources:23456};
  ctx.renderSearchInventory();
  assert.doesNotMatch($('stats-intro').textContent, /35,678/);
});
