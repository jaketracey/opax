// A state division's page names its chamber and keeps one heading (Jake, 16 Oct: the title on
// /doc/division-vic-la-2026-09-10-3 read "vic_la division"). The heading is the division's title
// or motion; the chamber is in the meta line by name; no reader-facing text carries a raw code.
// Divisions here are fixtures; the motion is invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { CHAMBER_LABELS, chamberLabel } from '../public/labels.js';
import * as divisionMarkdownModule from '../public/division-markdown.js';
import * as divisionAgainstModule from '../public/division-against-party.js';
const { divisionPlain } = divisionMarkdownModule;
import { renderDivisionAnswer } from '../src/seo-content.ts';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const CODES = ['vic_la', 'vic_lc', 'nsw_la', 'nsw_lc', 'qld', 'qld_la', 'sa_ha', 'sa_lc', 'wa_la', 'wa_lc',
  'tas_ha', 'tas_lc', 'act', 'act_la', 'nt', 'nt_la', 'representatives', 'senate'];
const RAW = new RegExp(`\\b(?:${CODES.filter((c) => c.includes('_')).join('|')})\\b`);
const MOTION = 'That the following words be added to the end of the motion: ‘and notes the report’. The words were not added.';

/** A top-level function's source, by brace matching from its declaration. */
function fn(name) {
  const start = app.search(new RegExp(`\\n(?:async )?function ${name}\\(`));
  assert.ok(start >= 0, `app.js declares ${name}`);
  let depth = 0;
  for (let i = app.indexOf('{', app.indexOf(')', start)); i < app.length; i++) {
    if (app[i] === '{') depth++;
    else if (app[i] === '}' && --depth === 0) return app.slice(start, i + 1);
  }
  throw new Error(`unbalanced ${name}`);
}
const constLine = (name) => app.match(new RegExp(`\\nconst ${name} = [^\\n]+`))[0];

test('every chamber code has a reader name, and an unknown code is never shown', () => {
  for (const code of CODES) {
    const label = chamberLabel(code);
    assert.ok(label, code);
    assert.doesNotMatch(label, /_/, code);
  }
  assert.equal(chamberLabel('vic_la'), 'Legislative Assembly (Victoria)');
  assert.equal(chamberLabel('VIC_LC'), 'Legislative Council (Victoria)');
  assert.equal(chamberLabel('sa_ha'), 'House of Assembly (South Australia)');
  assert.equal(chamberLabel('act'), chamberLabel('act_la'));
  assert.equal(chamberLabel('senate'), 'Senate');
  assert.equal(chamberLabel('xx_zz'), '');
  assert.equal(chamberLabel(null), '');
});

// The chamber is the record's own house, never read off its key: a federal day They Vote For You
// has not published yet is keyed from OpenAustralia's XML (division-federal-senate-oa-2026-10-15-3,
// 17 Oct) and is still the Senate. One division is one page: the XML key is used only where
// They Vote For You has no division with that house, date and number.
test('every published division names its chamber, and one federal division has one page', () => {
  const dir = new URL('../public/divisions/', import.meta.url);
  const pages = new Map();
  for (const file of readdirSync(dir).filter((f) => f.startsWith('division-'))) {
    const d = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
    assert.ok(CHAMBER_LABELS[d.house], `${file}: house ${d.house}`);
    if (d.jurisdiction !== 'federal') continue;
    const number = /-oa-\d{4}-\d{2}-\d{2}-(\d+)$/.exec(d.key)?.[1] ?? /\/divisions\/[a-z]+\/\d{4}-\d{2}-\d{2}\/(\d+)$/.exec(d.source_url || '')?.[1];
    if (!number) continue;
    const id = `${d.house} ${d.date} ${Number(number)}`;
    assert.ok(!pages.has(id), `${file} and ${pages.get(id)} are one division (${id})`);
    pages.set(id, file);
  }
});

/** app.js's division heading and page renderer, with the page's DOM and helpers stubbed. */
function divisionPage() {
  const nodes = new Map();
  const node = () => ({ textContent: '', innerHTML: '', hidden: true, focus() {}, querySelector: () => null });
  const context = {
    uiLabels: { chamberLabel, sourceLineHTML: (o) => `<p class="source">${o.source}: ${o.originals.map((x) => x.label).join(', ')}</p>` },
    divisionMarkdown: divisionMarkdownModule, divisionAgainst: divisionAgainstModule, personUrl: (n) => `/person/${n}`,
    $: (id) => { if (!nodes.has(id)) nodes.set(id, node()); return nodes.get(id); },
    esc: (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]),
    setStatus() {}, setCrumbs() {}, crumbsFor: () => [], billOutcomeLabelHTML: (r) => r || '', fmtDate: (d) => d,
    askHash: (q) => `/ask?q=${encodeURIComponent(q)}`, safeUrl: (u) => u, billSplitParts: () => null, BILL_SPLIT_LEGEND: '',
    moreMenuHTML: (items) => items.filter(Boolean).map((i) => `<a href="${i.href || '#'}">${i.label}</a>`).join(''),
    billNoteHTML: (t) => `<p>${t}</p>`, entityHrefAttr: () => '', billHash: () => '', pageMenusReady: new Promise(() => {}),
    loadDivisionNames: () => new Promise(() => {}), sentenceCase: (s) => String(s || ''),
  };
  runInNewContext(`${fn('chamberLabel')}\n${fn('sourceLineHTML')}\n${constLine('billHouse')}\n${fn('billStage')}\n${fn('billQuestion')}
    ${constLine('BILL_DESCRIPTION')}\n${constLine('BILL_PLACEHOLDER')}\n${constLine('billFlat')}\n${fn('billNoteRepair')}\n${fn('billStripStage')}\n${fn('billStripTitle')}
    ${fn('divisionBillsHTML')}
    ${fn('firstSentence')}\n${fn('divisionHeading')}\n${fn('divisionAgainstHTML')}\n${fn('renderDivisionDoc')}
    Object.assign(globalThis, { billHouse, divisionHeading, renderDivisionDoc, divisionBillsHTML });`, context);
  return { ...context, nodes };
}

test('a state division is headed by its motion, with its chamber by name in the meta line', () => {
  const ctx = divisionPage();
  // Community links preserve the division slug, including any raw chamber code.
  // Test the copy and accessible labels separately from those destinations.
  const copy = id => ctx.$(id).innerHTML.replace(/ href="\/community\?[^"]*"/g, '') + ctx.$(id).textContent;
  for (const code of CODES) {
    const d = { house: code, jurisdiction: code === 'senate' || code === 'representatives' ? 'federal' : code.split('_')[0],
      date: '2026-09-10', ayes: 27, noes: 52, result: 'negative', name: MOTION, question: MOTION, members: [],
      source_url: 'https://example.test/hansard.pdf' };
    const { title, house } = ctx.divisionHeading(d, null);
    assert.equal(title, 'That the following words be added to the end of the motion: ‘and notes the report’.', code);
    assert.equal(house, chamberLabel(code), code);
    ctx.renderDivisionDoc({ d, entry: null, bills: [] }, `division-${code}-2026-09-10-1`, false);
    const heading = ctx.$('doc-title').textContent, meta = ctx.$('doc-meta').innerHTML;
    assert.equal(heading, title, code);
    assert.doesNotMatch(heading, /division$/, code);
    assert.ok(meta.includes(ctx.esc(chamberLabel(code))), `${code}: the meta line names the chamber`);
    for (const id of ['doc-title', 'doc-meta', 'doc-bill', 'doc-text']) {
      assert.doesNotMatch(copy(id), RAW, `${code} ${id}`);
      assert.doesNotMatch(ctx.$(id).innerHTML, /<h1\b/, `${code} ${id}: the page keeps one h1`);
    }
    // The motion leads under the title, before the party and member blocks.
    const bill = ctx.$('doc-bill').innerHTML;
    assert.match(bill, /<div class="division-question division-markdown"><p>That the following words/, `${code}: the question leads`);
    assert.doesNotMatch(bill, /<details|Read the full question/, `${code}: the question is never folded`);
    assert.doesNotMatch(ctx.$('doc-text').innerHTML, /division-question/, `${code}: the question is not repeated below`);
    const federal = d.jurisdiction === 'federal';
    assert.equal(ctx.$('doc-text').innerHTML.includes('They Vote For You'), federal, `${code}: the count's source`);
  }
  // A division read from OpenAustralia's XML names its chamber and its source, never the key's "oa".
  for (const [house, name] of [['senate', 'Senate'], ['representatives', 'House of Representatives']]) {
    const d = { key: `federal-${house}-oa-2026-10-15-3`, house, jurisdiction: 'federal', date: '2026-10-15', ayes: 25, noes: 32,
      result: 'negative', name: MOTION, question: MOTION, members: [],
      source_url: `https://data.openaustralia.org.au/scrapedxml/${house}_debates/2026-10-15.xml` };
    assert.equal(ctx.divisionHeading(d, null).house, name);
    ctx.renderDivisionDoc({ d, entry: null, bills: [] }, `division-${d.key}`, false);
    const text = ['doc-title', 'doc-meta', 'doc-bill', 'doc-text'].map(copy).join(' ');
    assert.ok(ctx.$('doc-meta').innerHTML.includes(name), `${house}: the meta line names the chamber`);
    assert.ok(ctx.$('doc-meta').innerHTML.includes(`href="${d.source_url}"`), 'the original count is linked alongside the result');
    assert.doesNotMatch(text, /\b(?:representatives|senate)[_-]oa\b|They Vote For You/, house);
    assert.match(ctx.$('doc-text').innerHTML, /OpenAustralia/, `${house}: the count's source`);
  }
  // A recorded title still leads; with neither title nor motion the heading is plain "Division".
  assert.equal(ctx.divisionHeading({ house: 'vic_la', name: MOTION }, { title: 'Second reading' }).title, 'Second reading');
  assert.deepEqual({ ...ctx.divisionHeading({ house: 'xx_zz' }, null) }, { title: 'Division', house: 'Parliament' });
  assert.equal(ctx.billHouse('Assent'), 'Assent', 'a stage house the record writes out stays as written');
  // The bills on one line: the first by name, the rest folded behind a count.
  assert.equal(ctx.divisionBillsHTML([]), '');
  const one = ctx.divisionBillsHTML([{ key: 'a', title: 'Fixture Bill 2026' }]);
  assert.match(one, /^<div class="division-bills">On the <a [^>]*>Fixture Bill 2026<\/a><\/div>$/);
  const three = ctx.divisionBillsHTML([{ key: 'a', title: 'Fixture Bill 2026' }, { key: 'b', title: 'Second Bill' }, { key: 'c', title: 'Third Bill' }]);
  assert.match(three, /<summary>and 2 related bills<\/summary>/);
  assert.match(ctx.divisionBillsHTML([{ key: 'a', title: 'A' }, { key: 'b', title: 'B' }]), /<summary>and 1 related bill<\/summary>/);
});

test("the Worker's division page has one h1, the motion, and names the chamber", () => {
  for (const code of CODES) {
    const { html, description } = renderDivisionAnswer({ key: `${code}-2026-09-10-1`, house: code, date: '2026-09-10',
      result: 'negative', ayes: 27, noes: 52, name: MOTION, question: MOTION, members: [], bills: [] }, [], new Map());
    assert.equal((html.match(/<h1\b/g) || []).length, 1, code);
    assert.match(html, /<h1>That the following words be added to the end of the motion: ‘and notes the report’\.<\/h1>/, code);
    assert.ok(description.startsWith(`${chamberLabel(code)}, 2026-09-10.`), code);
    assert.doesNotMatch(html, RAW, code);
  }
  for (const [house, name] of [['senate', 'Senate'], ['representatives', 'House of Representatives']]) {
    const { html, description } = renderDivisionAnswer({ key: `federal-${house}-oa-2026-10-15-3`, house, jurisdiction: 'federal',
      date: '2026-10-15', result: 'negative', ayes: 25, noes: 32, name: MOTION, question: MOTION, members: [], bills: [] }, [], new Map());
    assert.ok(description.startsWith(`${name}, 2026-10-15.`), house);
    assert.doesNotMatch(html, /[_-]oa\b/, house);
  }
});

test('a division shows its whole question once, open, past an abbreviation such as "No."', () => {
  const ctx = divisionPage();
  const question = 'The question is that business of the Senate notice of motion No. 7, standing in the name of Senator Henderson, be agreed to.';
  const d = { house: 'senate', jurisdiction: 'federal', date: '2026-11-26', ayes: 28, noes: 31, result: 'negative',
    name: 'COMMITTEES - Reference', question, members: [], source_url: 'https://data.openaustralia.org.au/scrapedxml/senate_debates/2026-11-26.xml' };
  ctx.renderDivisionDoc({ d, entry: null, bills: [] }, 'division-federal-senate-oa-2026-11-26-4', false);
  const bill = ctx.$('doc-bill').innerHTML;
  assert.ok(bill.includes(question), 'the whole question is on the page');
  assert.equal(bill.split('The question is that').length - 1, 1, 'and only once');
  assert.doesNotMatch(bill, /<details|<summary/);
});

test('a division can be saved or discussed with its own source after moving between votes', () => {
  const ctx = divisionPage();
  for (const key of ['federal-representatives-10620', 'federal-senate-10178']) {
    const slug = 'division-' + key;
    const d = JSON.parse(readFileSync(new URL('../public/divisions/' + slug + '.json', import.meta.url), 'utf8'));
    ctx.renderDivisionDoc({ d, entry: null, bills: [] }, slug, false);
    const html = ctx.$('doc-bill').innerHTML;
    for (const action of ['lists','new-thread']) {
      assert.ok(html.includes('/community?view=' + action + '&source=' + encodeURIComponent('/doc/' + slug)));
    }
    assert.ok(html.includes(d.source_url));
    assert.ok(html.includes('Copy link'));
    if (key === 'federal-representatives-10620') assert.match(html,/OPAX shows up to 2,000 characters/);
  }
});

function recordViews(d, entry = null) {
  const ctx = divisionPage();
  ctx.renderDivisionDoc({ d, entry, bills: d.bills || [] }, d.slug, false);
  return [
    ctx.$('doc-title').textContent + ' ' + ctx.$('doc-meta').innerHTML + ' ' + ctx.$('doc-bill').innerHTML,
    renderDivisionAnswer(d, [], new Map()).html.split('<h2>How each member voted</h2>')[0],
  ];
}

const readDivision = key => JSON.parse(readFileSync(new URL('../public/divisions/division-' + key + '.json', import.meta.url)));

test('a missing question or a heading copied into the question field is identified beside the result', () => {
  for (const [key, reference, entry] of [
    ['federal-senate-10707', 'Division 12', { stage: 'Limitation of debate' }],
    ['federal-senate-10113', 'Division 2', { stage: 'Third reading' }],
    ['federal-senate-oa-2026-11-26-8', 'Division 8', { stage: 'Second reading' }],
    ['vic-lc-2026-12-23-1', 'OPAX division 1', null],
  ]) {
    const d = readDivision(key);
    assert.ok(d.question === null || d.question === d.name);
    for (const html of recordViews(d, entry)) {
      assert.ok(html.includes(reference), key);
      assert.ok(html.includes('href="' + d.source_url + '"'), key);
      assert.match(html, /no separate wording for the question put/);
      assert.doesNotMatch(html, /<h2>Question<\/h2>/);
      assert.equal(html.split(d.name).length - 1, 1, 'keep the full heading once even when a bill stage leads');
    }
  }
});

test('two identical Victorian amendments keep their wording and distinct order on the same sitting day', () => {
  const votes = [3, 4].map(n => readDivision('vic-lc-2026-12-23-' + n));
  assert.equal(votes[0].question, votes[1].question);
  assert.notEqual(votes[0].result, votes[1].result);
  for (const [i, d] of votes.entries()) {
    for (const html of recordViews(d)) {
      assert.ok(html.includes('OPAX division ' + (i + 3)));
      assert.ok(html.includes(d.question));
      assert.doesNotMatch(html, /no separate wording|earlier record|list is partial/);
    }
  }
});

test('the reader discloses retained and partial rolls independently even when headcounts match', () => {
  const nsw = readDivision('nsw-lc-2026-11-19-5');
  const senate = readDivision('federal-senate-10701');
  const house = readDivision('federal-representatives-4199');
  assert.equal(nsw.noes, 28);
  assert.equal(nsw.members.filter(m => m.vote === 'no').length, 27);
  assert.equal(house.ayes + house.noes, house.members.length);
  for (const html of recordViews(nsw)) {
    assert.match(html, /no separate wording/);
    assert.match(html, /kept the earlier record/);
    assert.match(html, /member list is partial/);
    assert.doesNotMatch(html, /fewer names/);
  }
  for (const html of recordViews(senate)) {
    assert.match(html, /kept the earlier record.*fewer names/);
    assert.doesNotMatch(html, /member list is partial/);
  }
  for (const html of recordViews(house)) {
    assert.match(html, /member list is partial/);
    assert.doesNotMatch(html, /earlier record/);
  }
});
