import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import {workerFetch} from './helpers/worker-fetch.mjs';
import {mountComparisons} from '../public/home-data.js';

const built = await build({entryPoints:[new URL('../src/home-briefing.ts',import.meta.url).pathname],
  bundle:true,write:false,platform:'node',format:'esm'});
const {renderComparisons} = await import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64'));
const catalogue = JSON.parse(readFileSync(new URL('../public/social/speeches.json', import.meta.url)));
const shell = readFileSync(new URL('../public/home.html', import.meta.url), 'utf8');
const now = Date.parse(catalogue.asOf + 'T01:00:00Z');
const markup = renderComparisons(catalogue, now);

test('the first comparison rotates hourly and each link carries the reviewed words, date and proof status', () => {
  const active = new Set();
  const pairs = JSDOM.fragment(markup).querySelectorAll('.quote-pair');
  assert.ok(pairs.length >= 2 && pairs.length <= 8);
  for (let i = 0; i < pairs.length; i++) {
    const doc = new JSDOM(renderComparisons(catalogue, now + i * 3600000)).window.document;
    const [early, late] = doc.querySelector('.quote-pair').children;
    assert.equal(doc.querySelectorAll('.brief-quote:not([inert])').length, 1);
    assert.equal(late.hasAttribute('inert'), false);
    assert.equal(doc.querySelector('noscript a').getAttribute('href'), early.getAttribute('href'));
    const pair = catalogue.speeches.find(p => '/doc/' + p.recent.slug === late.getAttribute('href'));
    active.add(pair.speaker);
    for (const [link, speech] of [[early, pair.earlier], [late, pair.recent]]) {
      assert.equal(link.getAttribute('href'), '/doc/' + speech.slug);
      assert.equal(link.querySelector('blockquote').textContent, '“' + speech.excerpt.quote + '”');
      assert.equal(link.querySelector('img').getAttribute('src'), '/photos/' + pair.personId + '.webp');
      assert.equal(link.dataset.year, speech.date.slice(0,4));
      assert.equal(link.querySelector('small').textContent.includes('Proof Hansard'), speech.excerpt.proof);
    }
  }
  assert.equal(active.size, pairs.length);
});

test('only complete reviewed pairs qualify, independently of the printed fallback speaker', () => {
  const pair = catalogue.speeches.find(p => p.earlier.excerpt && p.recent.excerpt && p.speaker !== 'Henry Pike');
  const render = speeches => renderComparisons({...catalogue, speeches}, now);
  assert.equal(render([null, {...pair, personId:'../other'}, {...pair, recent:{...pair.recent, excerpt:null}},
    {...pair, earlier:{...pair.earlier, slug:'x'}}, {...pair, chamber:'other'}]), null);
  const html = render([{...pair, speaker:'<img onerror="x">'}]);
  assert.ok(html.includes('&lt;img'));
  assert.equal(JSDOM.fragment(html).querySelectorAll('img').length, 2);
  assert.equal(renderComparisons(catalogue, now - 86400000), null);
});

test('homepage validators cover the comparison and a missing catalogue keeps both fallback speeches', async () => {
  const url = '/social/speeches.json';
  const pair = catalogue.speeches.find(p => p.earlier.excerpt && p.recent.excerpt && p.speaker !== 'Henry Pike');
  const assets = {[url]:{asOf:pair.recent.date, speeches:[pair]}};
  const response = await workerFetch('/', {}, {}, {assets});
  const doc = new JSDOM(await response.text()).window.document;
  assert.equal(doc.querySelector('#quote-late').getAttribute('href'), '/doc/' + pair.recent.slug);
  const stale = await workerFetch('/', {}, {headers:{'If-None-Match':response.headers.get('etag')}}, {assets:{[url]:{}}});
  assert.equal(stale.status, 200);
  assert.notEqual(stale.headers.get('etag'), response.headers.get('etag'));
  const fallback = new JSDOM(await stale.text()).window.document;
  assert.equal(fallback.querySelector('#quote-late').getAttribute('href'), '/doc/speech-1635640');
  assert.equal(fallback.querySelector('#quote-early').getAttribute('href'), '/doc/speech-1571703');
});

function reader(t, {reduced = false, fallback = false} = {}) {
  const {window} = new JSDOM(shell, {url:'https://opax.test/',pretendToBeVisual:true});
  t.after(() => window.close());
  const root = window.document.querySelector('.brief-compare');
  const find = selector => root.querySelector(selector);
  if (!fallback) find('#quote-cards').innerHTML = markup;
  let intersect;
  window.IntersectionObserver = class { constructor(fn) { intersect = fn; } observe() {} };
  window.matchMedia = () => ({matches:reduced, addEventListener() {}});
  let timer;
  window.setTimeout = (fn, ms) => { assert.equal(ms, 20000); assert.equal(timer, undefined); return timer = fn; };
  window.clearTimeout = fn => { if (timer === fn) timer = undefined; };
  mountComparisons(root);
  const tick = () => { const fn = timer; timer = undefined; fn?.(); };
  return {window, root, find, tick, visible: ratio => intersect([{intersectionRatio:ratio}]),
    current: () => find('.brief-quote:not([inert])').getAttribute('href')};
}

test('clock holds offscreen, on hover, in a background tab and during keyboard reading', async t => {
  const {window, root, find, tick, visible, current} = reader(t);
  const first = current();
  visible(.2); tick(); assert.equal(current(), first);
  visible(1);
  root.dispatchEvent(Object.assign(new window.Event('pointerover'), {pointerType:'mouse'}));
  tick(); assert.equal(current(), first);
  root.dispatchEvent(new window.Event('pointerleave'));
  find('#quote-pick').focus(); tick(); assert.equal(current(), first);
  find('#quote-pick').blur(); await Promise.resolve();
  for (const hidden of [true, false]) {
    Object.defineProperty(window.document, 'hidden', {configurable:true, value:hidden});
    window.document.dispatchEvent(new window.Event('visibilitychange'));
    tick();
    assert.equal(current() === first, hidden);
  }
  assert.equal(find('#quote-pick').selectedIndex, 1);
});

test('years and speaker choices hold, Next advances, and explicit Play resumes while focused', t => {
  const {window, find, tick, visible, current} = reader(t);
  visible(1);
  const pick = find('#quote-pick');
  pick.selectedIndex = 1;
  pick.dispatchEvent(new window.Event('change'));
  find('#quote-years button').click();
  const earlier = current();
  tick(); assert.equal(current(), earlier);
  assert.equal(find('#quote-years button').getAttribute('aria-controls'), find('.brief-quote:not([inert])').id);
  assert.equal(find('#quote-years button').getAttribute('aria-pressed'), 'true');
  find('#quote-next').click();
  assert.equal(pick.selectedIndex, 2 % pick.length);
  assert.equal(find('#quote-years button:last-child').getAttribute('aria-pressed'), 'true');
  const selected = current();
  tick(); assert.equal(current(), selected);
  find('#quote-play').focus(); find('#quote-play').click();
  tick(); assert.notEqual(current(), selected);
  find('#quote-play').click();
  const paused = current(); tick(); assert.equal(current(), paused);
});

test('reduced motion starts paused, and a lone fallback retains its year controls', t => {
  const {visible, find, tick, current} = reader(t, {reduced:true});
  const first = current();
  visible(1); tick(); assert.equal(current(), first);
  find('#quote-next').click(); assert.notEqual(current(), first);
  const one = reader(t, {fallback:true});
  assert.equal(one.find('.quote-playback').hidden, true);
  one.find('#quote-years button').click();
  assert.equal(one.current(), '/doc/speech-1571703');
});
