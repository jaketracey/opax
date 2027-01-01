import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { JSDOM } from 'jsdom';
import * as growthModules from '../public/growth-modules.js';
import { machineLabelHTML, machineNoticeHTML, sourceLineHTML } from '../public/labels.js';
import { shortDate as fmtDate } from '../public/format.js';
import { mountBillText } from '../public/bill-text.js';

const read = path => readFileSync(new URL('../public/' + path, import.meta.url), 'utf8');
const bill = id => JSON.parse(read('bills/au-federal-' + id + '.json'));
const app = read('app.js');
const cut = (from, to) => app.slice(app.indexOf(from), app.indexOf(to, app.indexOf(from)));
const render = runInNewContext(
  cut('function directoryHash(', '/** A year span')
  + cut('const BILL_SOURCE_NAMES', '/** The head of every bill list row')
  + cut('function billSummaryHTML(', '/** /bill/<key>')
  + '({ billRelatedHTML, billSummaryHTML })',
  { growthModules, machineLabelHTML, machineNoticeHTML, sourceLineHTML, fmtDate,
    safeUrl: url => /^https:\/\//.test(url) && url, esc: String, URLSearchParams,
    entityHrefAttr: url => `href="${url}"` }
);

test('a draft with no closing date makes no open invitation or claim about later introduction', () => {
  const draft = bill('ed-online-safety-digital-duty-of-care-2026');
  const html = render.billRelatedHTML(draft);
  const view = JSDOM.fragment(html);
  assert.doesNotMatch(html, /open for consultation|have your say|not yet introduced/i);
  assert.equal(view.querySelector('a[href^="https:"]').href, draft.consultation.url);
  const search = view.querySelector('a[href^="/bills?"]');
  assert.equal(new URL(search.href, 'https://opax.com.au').searchParams.get('q'), draft.title);
  assert.ok(!html.includes('au-federal-r7553'), 'its name alone cannot establish a successor');
  const known = render.billRelatedHTML({...draft, became: 'au-federal-r1234'});
  assert.match(known, /href="\/bill\/au-federal-r1234"/);
  assert.doesNotMatch(known, /href="\/bills\?/);
});

test('summary identifies its source and puts matching documents first without changing the source list', () => {
  const samples = [
    ['alrc-2430', 'Second reading speech'],
    ['r7149', 'Revised explanatory memorandum', 'em_revised'],
    ['r7553', 'Bill text as passed', 'text'],
    ['r7400', 'Bill text as introduced', 'text'],
    ['ed-online-safety-digital-duty-of-care-2026', 'Exposure draft', 'exposure_draft'],
  ];
  for (const [id, label, kind] of samples) {
    const record = bill(id), initial = structuredClone(record.sources);
    const view = JSDOM.fragment(render.billSummaryHTML(record));
    assert.equal(view.querySelector('.ui-source-name').textContent, label);
    if (kind) assert.equal(view.querySelector('.ui-sheet-originals a').href, initial.find(s => s.kind === kind).url);
    assert.equal(view.querySelectorAll('.ui-sheet-originals a').length, initial.length);
    assert.deepEqual(record.sources, initial);
  }
});

async function reader(t, record, response, params = {}) {
  const { window } = new JSDOM('<div id="slot"></div>', { url: 'https://opax.com.au/bill/' + record.key });
  const slot = window.document.querySelector('#slot');
  const globals = { document: window.document, location: window.location, fetch: async () => response };
  for (const [key, value] of Object.entries(globals)) {
    const before = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => before ? Object.defineProperty(globalThis, key, before) : delete globalThis[key]);
  }
  const handle = mountBillText(slot, { bill: record, ...params });
  t.after(() => { handle.destroy(); window.close(); });
  await handle.ready;
  return { slot, handle };
}

test('missing text links to the explanatory document without presenting it as the bill', async t => {
  const record = bill('alrc-4148');
  const { slot, handle } = await reader(t, record, new Response(null, {status:404}));
  assert.ok(slot.hidden, 'an empty optional reader stays collapsed on ordinary visits');
  handle.selectVersion('missing', {open:true});
  assert.ok(!slot.hidden, 'a request for a version makes the fallback visible');
  const link = slot.querySelector('a');
  assert.equal(link.href, record.sources[0].url);
  assert.equal(link.textContent, 'Explanatory memorandum');
  assert.doesNotMatch(slot.textContent, /original bill document/i);
});

test('a failed version lookup keeps the requested record, related Act and retry visible', async t => {
  const record = bill('alrc-2430');
  const { slot } = await reader(t, record, new Response(null, {status:502}), { requestedVersion:'absent' });
  assert.ok(!slot.hidden);
  assert.equal(slot.querySelector('a').href, record.acts[0].frl_uri);
  assert.match(slot.querySelector('a').textContent, /Act/);
  assert.equal(slot.querySelector('button').textContent, 'Check again');
  assert.match(slot.querySelector('.bill-text-notice').textContent, /could not be checked/);
});

test('earlier text identifies the different version summarised above without changing the selection', async t => {
  const record = bill('r7553');
  const versions = ['first-reps','aspassed'].map(stage => ({
    id: 'r7553-' + stage, source_version: 'r7553_' + stage, status: 'complete',
    text_url: '/bill-texts/' + record.key + '/r7553-' + stage + '.json',
  }));
  const manifest = {bill_key: record.key, versions, default_version_id: versions[0].id};
  const { slot, handle } = await reader(t, record, Response.json(manifest));
  const notice = slot.querySelector('.bill-text-notice');
  assert.match(notice.textContent, /In short.*as passed.*25 Nov 2026/);
  assert.equal(slot.querySelector('select').value, versions[0].id);
  handle.selectVersion(versions[1].id);
  assert.doesNotMatch(notice.textContent, /In short/);
});

test('a temporary text lookup failure offers the official source and retry on an ordinary visit', async t => {
  const record = bill('r7553');
  const { slot } = await reader(t, record, new Response(null, {status:502}));
  assert.ok(!slot.hidden);
  assert.equal(slot.querySelector('button').textContent, 'Check again');
  assert.equal(slot.querySelector('a').href, record.sources.find(s => ['billhome','text'].includes(s.kind)).url);
});

test('a version index for a different bill is a failed check, not evidence of missing text', async t => {
  const response = Response.json({bill_key:'au-federal-r7573', versions:[{id:'r7573-first-reps'}]});
  const { slot } = await reader(t, bill('r7553'), response, {open:true});
  assert.match(slot.querySelector('.bill-text-notice').textContent, /could not be checked/);
  assert.equal(slot.querySelector('button').textContent, 'Check again');
  assert.equal(slot.querySelector('select'), null);
});

test('the full selected stage and date stay readable outside the closed select, even without text', async t => {
  const record = bill('r7553');
  const versions = [
    {id:'r7553-aspassed', source_version:'r7553_aspassed', stage_label:'As passed by both houses',
      date:'2026-11-25', status:'complete', text_url:'/bill-texts/' + record.key + '/r7553-aspassed.json'},
    {id:'r7553-first-reps', source_version:'r7553_first-reps', stage_label:'First reading — House of Representatives',
      date:'2026-10-15', status:'unavailable'},
  ];
  const { slot, handle } = await reader(t, record, Response.json({bill_key:record.key, versions}));
  const notice = slot.querySelector('.bill-text-notice');
  assert.match(notice.textContent, /As passed by both houses · 25 Nov 2026/);
  handle.selectVersion(versions[1].id);
  assert.match(notice.textContent, /First reading — House of Representatives · 15 Oct 2026 · text unavailable/);
  assert.match(notice.textContent, /In short.*as passed.*25 Nov 2026/);
  assert.equal(slot.querySelector('.bill-text-read'), null);
  handle.selectVersion('unknown');
  assert.doesNotMatch(notice.textContent, /First reading|As passed/);
});

test('a legacy text summary needs one exact, dated source match to identify a different version', async t => {
  const record = bill('r7517');
  assert.equal(record.summary.source_version, undefined);
  const source = record.sources.find(s => s.kind === 'text');
  const passed = {id:'r7517-aspassed', source_version:'r7517_aspassed', status:'complete',
    date:'2026-10-15', text_url:'/bill-texts/' + record.key + '/r7517-aspassed.json'};
  const first = {id:'r7517-first-reps', source_version:'r7517_first-reps', status:'complete',
    date:'2026-07-01', source_url:source.url, text_url:'/bill-texts/' + record.key + '/r7517-first-reps.json'};
  for (const [name, candidates, sources, match] of [
    ['exact', [first], [source], true],
    ['different URL', [{...first, source_url:source.url + '?other'}], [source], false],
    ['different date', [{...first, date:'2026-07-02'}], [source], false],
    ['undated source', [first], [{...source, document_date:null}], false],
    ['missing URL', [{...first, source_url:null}], [{...source, url:null}], false],
    ['no text source', [first], [], false],
    ['two text sources', [first], [source, {...source, url:source.url + '?other'}], false],
    ['two matching versions', [first, {...first, id:'duplicate'}], [source], false],
  ]) {
    await t.test(name, async t => {
      const manifest = {bill_key:record.key, versions:[passed, ...candidates], default_version_id:passed.id};
      const { slot, handle } = await reader(t, {...record, sources}, Response.json(manifest));
      const notice = slot.querySelector('.bill-text-notice');
      assert.equal(slot.querySelector('select').value, passed.id);
      assert.equal(notice.textContent.includes('In short'), match);
      if (match) {
        assert.match(notice.textContent, /as introduced on 1 Jul 2026/);
        handle.selectVersion(first.id);
        assert.doesNotMatch(notice.textContent, /In short/);
      }
    });
  }
});
