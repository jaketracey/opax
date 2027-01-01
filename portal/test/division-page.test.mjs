// The division page (pass 4G): who voted which way comes from the published
// export where it lists members, and otherwise from the division's own record
// in the index, by the same /api/resource read the page always made. Record
// data is never dropped to simplify the page; a failed read leaves the counts
// and the party split with a one-line note. Every fetch here is a stub.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { JSDOM } from 'jsdom';
import { personUrl } from '../public/canonical-urls.js';
import * as uiLabels from '../public/labels.js';
import { renderDivisionAnswer } from '../src/seo-content.ts';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/** A top-level function's source, by brace matching from its declaration. */
function fn(name) {
  const start = app.search(new RegExp(`\\n(?:async )?function ${name}\\(`));
  assert.ok(start >= 0, `app.js declares ${name}`);
  let parens = 0, body = start + app.slice(start).indexOf('(');
  for (; body < app.length; body++) {
    if (app[body] === '(') parens++;
    else if (app[body] === ')' && --parens === 0) break;
  }
  let depth = 0;
  for (let i = app.indexOf('{', body); i < app.length; i++) {
    if (app[i] === '{') depth++;
    else if (app[i] === '}' && --depth === 0) return app.slice(start, i + 1);
  }
  throw new Error(`unbalanced ${name}`);
}

/** The division helpers, with `api` (the page's fetch wrapper) stubbed. */
function page(answers) {
  const calls = [];
  const context = {
    personUrl,
    uiLabels,
    partyChipHTML: uiLabels.partyLabelHTML,
    calls,
    api: async (path) => {
      calls.push(path);
      const answer = answers[path];
      if (answer instanceof Error || answer === undefined) throw answer || new Error('Request failed (502)');
      return answer;
    },
    esc: (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]),
    billNoteHTML: (text) => `<p>${String(text)}</p>`,
  };
  runInNewContext(`${fn('divisionNamesFromResource')}\n${fn('loadDivisionNames')}\n${fn('divisionMembersHTML')}
    ${fn('foldText')}\n${fn('wireDivisionFinder')}
    Object.assign(globalThis, { divisionNamesFromResource, loadDivisionNames, divisionMembersHTML, wireDivisionFinder });`, context);
  return context;
}
const slug = 'division-federal-representatives-1080';
/** A plain copy: the helpers run in their own realm, so compare by value. */
const plain = (v) => JSON.parse(JSON.stringify(v));
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('the historical 2006 Senate teller mismatch distinguishes names from the source tally in both renderers', async () => {
  // The audit repaired the published headline. Keep its original mismatch as
  // a frozen input so this disclosure regression still exercises both counts.
  const { record: d } = JSON.parse(readFileSync(new URL('./fixtures/division-teller-mismatch.json', import.meta.url)));
  assert.equal(d.date, '2006-11-07');
  assert.equal(d.ayes, 5);
  assert.equal(d.members.filter(m => m.vote === 'aye').length, 6);
  const ctx = page({});
  // Party chips are tested separately; this assertion concerns counts and names.
  ctx.partyChipHTML = party => party;
  const names = await ctx.loadDivisionNames(d.slug, d);
  for (const html of [ctx.divisionMembersHTML(names, d), renderDivisionAnswer(d, [], new Map()).html]) {
    assert.match(text(html), /Ayes 6 named \(tally 5\)/);
    assert.match(text(html), /Noes 54 named \(tally 53\)/);
    for (const name of ['Andrew Bartlett', 'Bob Brown', 'Kerry Nettle', 'Lyn Allison', 'Natasha Stott Despoja', 'Rachel Siewert']) {
      assert.ok(html.includes(name), name);
    }
  }
});

test('the published 2006 Senate division uses the reviewed primary counts including tellers in both renderers', async () => {
  const d = JSON.parse(readFileSync(new URL('../public/divisions/division-federal-senate-1158.json', import.meta.url)));
  const { record: before } = JSON.parse(readFileSync(new URL('./fixtures/division-teller-mismatch.json', import.meta.url)));
  const review = JSON.parse(readFileSync(new URL('../../scripts/evidence/division-tallies.json', import.meta.url)));
  const proof = review.divisions[d.key];
  assert.equal(proof.evidence_url, 'https://data.openaustralia.org.au/scrapedxml/senate_debates/2006-11-07.xml');
  assert.equal(proof.source_gid, 'uk.org.publicwhip/lords/2006-11-07.73.1');
  assert.deepEqual([before.ayes, before.noes], [5, 53]);
  assert.deepEqual(proof.before, [before.ayes, before.noes]);
  assert.deepEqual(proof.after, [6, 54]);
  assert.deepEqual([d.ayes, d.noes], [6, 54]);
  assert.deepEqual(d.members, before.members, 'the source count repair keeps every named vote');
  assert.equal(d._meta.member_coverage, 'recorded');
  const ctx = page({});
  ctx.partyChipHTML = party => party;
  const names = await ctx.loadDivisionNames(d.slug, d);
  assert.deepEqual(plain(ctx.calls), []);
  for (const html of [ctx.divisionMembersHTML(names, d), renderDivisionAnswer(d, [], new Map()).html]) {
    assert.match(text(html), /Ayes 6/);
    assert.match(text(html), /Noes 54/);
    assert.doesNotMatch(text(html), /named \(tally/);
    for (const name of ['Andrew Bartlett', 'Bob Brown', 'Kerry Nettle', 'Lyn Allison', 'Natasha Stott Despoja', 'Rachel Siewert']) {
      assert.ok(html.includes(name), name);
    }
  }
});

test('both renderers describe partial lists and zero tallies without substituting the name count', () => {
  const ctx = page({});
  const names = {aye:[{name:'Fixture One'}], no:[], paired:[{name:'Fixture Pair'}]};
  const d = {house:'nsw_lc', ayes:4, noes:0, members:[
    {name:'Fixture One', vote:'aye'}, {name:'Fixture Pair', vote:'paired'},
  ]};
  for (const html of [ctx.divisionMembersHTML(names, d), renderDivisionAnswer(d, [], new Map()).html]) {
    assert.match(text(html), /Ayes 1 named \(tally 4\)/);
    assert.doesNotMatch(text(html), /Paired[^<]*tally/);
  }
  assert.match(text(ctx.divisionMembersHTML({...names, no:[{name:'Fixture Two'}]}, {ayes:1, noes:0})), /Noes 1 named \(tally 0\)/);
  const equal = ctx.divisionMembersHTML(names, {ayes:1, noes:0});
  assert.match(text(equal), /Ayes 1 Fixture One Noes 0 None named/);
  assert.doesNotMatch(equal, /named \(tally/);
  assert.match(text(ctx.divisionMembersHTML(names)), /Ayes 1 Fixture One/);
  assert.doesNotMatch(ctx.divisionMembersHTML(names), /tally 0/);
});

test('an export with a member list is the source: no index read, names linked to their entries', async () => {
  const ctx = page({});
  const d = { ayes: 2, noes: 1, members: [
    { name: 'Penny Allman-Payne', person_slug: 'penny-allman-payne', vote: 'aye' },
    { name: 'David Pocock', person_slug: 'david-pocock', vote: 'aye' },
    { name: 'Sue Lines', person_slug: 'sue-lines', vote: 'no' },
    { name: 'Fatima Payman', person_slug: 'fatima-payman', vote: 'absent' },
  ] };
  const names = await ctx.loadDivisionNames(slug, d);
  assert.deepEqual(plain(ctx.calls), []);
  assert.equal(names.from, 'export');
  const html = ctx.divisionMembersHTML(names, { ayes: 2, noes: 1 });
  assert.match(html, /<a href="\/subject\/person\/penny-allman-payne">Penny Allman-Payne<\/a>/);
  assert.match(text(html), /Ayes 2 Penny Allman-Payne David Pocock Noes 1 Sue Lines/);
  const groups = [...new JSDOM(html).window.document.querySelectorAll('.division-sides > div')];
  assert.equal(groups.length, 3);
  for (const side of groups.slice(0, 2)) assert.doesNotMatch(side.textContent, /Fatima Payman/);
  assert.match(groups[2].textContent, /Recorded as absent 1/);
  assert.match(groups[2].textContent, /Fatima Payman/);
});

function finder(ctx, names, counts) {
  const { document, Event, KeyboardEvent } = new JSDOM(ctx.divisionMembersHTML(names, counts)).window;
  ctx.wireDivisionFinder(document.querySelector('#division-members'));
  const input = document.querySelector('[role="searchbox"]');
  return {
    document, input, status: document.querySelector('[role="status"]'),
    search(value) { input.value = value; input.dispatchEvent(new Event('input')); },
    escape() { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); },
    rows: () => [...document.querySelectorAll('.division-sides > :not([hidden]) li:not([hidden])')],
  };
}

test('find a member or party in either column without changing links, tallies or fetching more records', async () => {
  const ctx = page({});
  const d = { ayes: 2, noes: 1, members: [
    { name: 'Alice Jordan-Baird', person_slug: 'alice-jordan-baird', party: 'Labor', vote: 'aye' },
    { name: "Clare O'Neil", person_slug: 'clare-oneil', party: 'Labor', vote: 'aye' },
    { name: 'Zoe McKenzie', person_slug: 'zoe-mckenzie', party: 'Liberal', vote: 'no' },
  ] };
  const f = finder(ctx, await ctx.loadDivisionNames(slug, d), d);
  const [alice, clare, zoe] = f.rows();
  assert.equal(f.input.labels[0].textContent.trim(), 'Find a member or party');
  f.search('  mckenzie ZOË ');
  assert.deepEqual(f.rows(), [zoe]);
  assert.equal(zoe.querySelector('a').getAttribute('href'), '/subject/person/zoe-mckenzie');
  assert.equal(f.document.querySelector('.division-sides > :not([hidden]) h3').textContent, 'Noes 1');
  assert.equal(f.status.textContent, 'Showing 1 of 3 names. Vote totals are unchanged.');
  f.search('ALP');
  assert.deepEqual(f.rows(), [alice, clare]);
  f.search('australian labor party');
  assert.deepEqual(f.rows(), [alice, clare]);
  f.search('Jordan Baird');
  assert.deepEqual(f.rows(), [alice]);
  f.search('oneil labor');
  assert.deepEqual(f.rows(), [clare]);
  f.document.querySelector('button').click();
  assert.equal(f.document.activeElement, f.input);
  assert.equal(f.input.value, '');
  assert.equal(f.status.textContent, '');
  assert.deepEqual(f.rows(), [alice, clare, zoe]);
  assert.deepEqual(ctx.calls, []);
});

test('Senate 10701 keeps each recorded absence searchable without counting it as a vote', async () => {
  const d = JSON.parse(readFileSync(new URL('../public/divisions/division-federal-senate-10701.json', import.meta.url)));
  const ctx = page({});
  const f = finder(ctx, await ctx.loadDivisionNames(d.slug, d), d);
  assert.equal(f.rows().length, d.members.length);
  assert.deepEqual([...f.document.querySelectorAll('.division-side')].map(h => h.textContent),
    ['Ayes 11', 'Noes 24', 'Recorded as absent 41']);
  f.search('Payman');
  assert.equal(f.status.textContent, 'Showing 1 of 76 names. Vote totals are unchanged.');
  const [row] = f.rows();
  assert.equal(row.querySelector('a').getAttribute('href'), '/subject/person/fatima-payman');
  const group = row.closest('.division-sides > div');
  assert.match(group.textContent, /Recorded as absent 41/);
  assert.match(group.textContent, /No vote counted/);
  assert.match(group.textContent, /leave/);
  f.escape();
  assert.equal(f.rows().length, 76);
  assert.deepEqual(ctx.calls, []);
});

test('a pair, an abstention and a missing name are never interpreted as absence', async () => {
  const ctx = page({});
  const d = { members: [{ name: 'Pair', vote: 'paired' }, { name: 'Abstention', vote: 'abstain' }, { name: 'Unknown' }] };
  const f = finder(ctx, await ctx.loadDivisionNames(slug, d), d);
  assert.doesNotMatch(f.document.body.textContent, /Recorded as absent/);
  assert.match(f.document.body.textContent, /Paired, not counted 1/);
});

test('a partial list retains the tally, paired status and caveat, even after no matches', () => {
  const f = finder(page({}), { aye: [{ name: 'Alex' }], no: [], paired: [{ name: 'Sam' }], missingParts: 1 }, { ayes: 3, noes: 0 });
  assert.equal(f.input.labels[0].textContent.trim(), 'Find a member');
  f.search('Sam');
  assert.equal(f.rows().length, 1);
  assert.equal(f.document.querySelector('.division-sides > :not([hidden]) h3').textContent, 'Paired, not counted 1');
  f.search('Unknown');
  assert.equal(f.rows().length, 0);
  assert.match(f.status.textContent, /missing name does not establish absence/);
  assert.match(f.document.querySelector('#division-members > .division-none').textContent, /Part of this list/);
  f.escape();
  assert.equal(f.input.value, '');
  assert.equal(f.rows().length, 2);
  assert.equal(f.document.querySelector('.division-sides [hidden]'), null);
  assert.equal(f.document.querySelector('h3').textContent, 'Ayes 1 named (tally 3)');
});

test('no finder is offered without a structured list of names', () => {
  for (const names of [{ failed: true }, { text: 'Record only' }, { aye: [], no: [], paired: [] }]) {
    assert.equal(finder(page({}), names).input, null);
  }
});

test('an export without members falls back to the same /api/resource read the page made before', async () => {
  // Since pass 4G's first cut the page called nothing here; production read the
  // division's record. The request is byte-for-byte the old one.
  assert.match(fn('loadDivisionNames'), /api\(`\/api\/resource\/\$\{encodeURIComponent\(slug\)\}`\)/);
  const ctx = page({
    [`/api/resource/${slug}`]: { slug, text: 'On 14 May 2013 …', metadata: {
      ayes_count: 2, noes_count: 2, ayes: ['Bronwyn Bishop', 'Tony Abbott'], noes: ['Gary Gray', 'Mark Dreyfus'], paired: ['Bob Katter'] } },
  });
  const names = await ctx.loadDivisionNames(slug, { ayes: 2, noes: 2, members: [] });
  assert.deepEqual(plain(ctx.calls), [`/api/resource/${slug}`]);
  assert.equal(names.from, 'record');
  const html = ctx.divisionMembersHTML(names, { ayes: 2, noes: 2 });
  assert.match(text(html), /Ayes 2 Bronwyn Bishop Tony Abbott Noes 2 Gary Gray Mark Dreyfus Paired, not counted 1 Bob Katter/);
  assert.doesNotMatch(html, /<a /, 'index names carry no person id, so they are not linked');
});

test('a division stored in parts reads every part; a part that fails says so and keeps the rest', async () => {
  const parts = [slug, `${slug}-p2`, `${slug}-p3`];
  const ctx = page({
    [`/api/resource/${slug}`]: { metadata: { ayes: ['A One', 'A Two'], noes: [], paired: [], part: 1, parts: 3, part_slugs: parts } },
    [`/api/resource/${slug}-p2`]: { metadata: { ayes: [], noes: ['N One', 'N Two'], paired: [], part: 2, parts: 3, part_slugs: parts } },
    [`/api/resource/${slug}-p3`]: new Error('Request failed (502)'),
  });
  const names = await ctx.loadDivisionNames(slug, { members: [] });
  assert.deepEqual(plain(ctx.calls), parts.map((s) => `/api/resource/${s}`));
  assert.deepEqual(plain(names.aye.map((m) => m.name)), ['A One', 'A Two']);
  assert.deepEqual(plain(names.no.map((m) => m.name)), ['N One', 'N Two']);
  assert.match(ctx.divisionMembersHTML(names, { ayes: 2, noes: 3 }), /Part of this list could not load just now\./);
});

test('a record that carries its names only in its body still gives the lists; one with none keeps its words', async () => {
  const body = 'On 23 December 2025 the NSW Legislative Council divided on President of the Legislative Council. '
    + 'Question: That this House dissent from the ruling of the President. Ayes 2: Mark Banasiak, Mark Latham. '
    + 'Noes 3: Scott Barrett, Sue Higginson, Rod Roberts. Paired (recorded, not counted): John Ruddick. '
    + 'The question was resolved in the negative (2–3).';
  const ctx = page({ [`/api/resource/${slug}`]: { text: body, metadata: { ayes_count: 2, noes_count: 3 } } });
  const names = await ctx.loadDivisionNames(slug, {});
  assert.deepEqual(plain([names.aye, names.no, names.paired].map((l) => l.map((m) => m.name))),
    [['Mark Banasiak', 'Mark Latham'], ['Scott Barrett', 'Sue Higginson', 'Rod Roberts'], ['John Ruddick']]);
  const bare = page({ [`/api/resource/${slug}`]: { text: 'The question was resolved in the negative.', metadata: {} } });
  const kept = await bare.loadDivisionNames(slug, {});
  assert.match(bare.divisionMembersHTML(kept), /<div class="division-markdown"><p>The question was resolved in the negative\.<\/p><\/div>/);
});

test('when the record cannot be read the block is one plain line, and the counts and split stay', async () => {
  const ctx = page({ [`/api/resource/${slug}`]: new Error('resource fetch failed (502)') });
  const names = await ctx.loadDivisionNames(slug, { ayes: 65, noes: 70, members: [] });
  assert.deepEqual(plain(names), { failed: true });
  const html = ctx.divisionMembersHTML(names, { ayes: 65, noes: 70 });
  assert.equal(text(html), 'Who voted which way The member list could not load just now; the counts and the party split are unaffected.');
  assert.doesNotMatch(html, /resource fetch failed/);
  // The page draws the counts and the party split before it asks for names.
  const render = fn('renderDivisionDoc');
  assert.ok(render.indexOf('billSplitParts(entry)') < render.indexOf('loadDivisionNames(slug, d)'));
  assert.match(render, /ayes, \$\{noes\.toLocaleString\(\)\} noes/);
});

test('unresolved roll names remain searchable without sending readers to the general directory', async () => {
  const ctx = page({});
  const d = { house: 'vic_lc', jurisdiction: 'vic', ayes: 1, noes: 1, members: [
    { name: 'Fixture <unresolved>', person_slug: 'fixture-unresolved', vote: 'no' },
    { name: 'Aiv Puglielli', person_slug: 'aiv-puglielli', party: 'Greens', vote: 'aye' },
  ] };
  const names = await ctx.loadDivisionNames(slug, d);
  for (const html of [ctx.divisionMembersHTML(names, d), renderDivisionAnswer(d, [], new Map()).html]) {
    assert.doesNotMatch(html, /href="\/subject\/person"/);
    assert.match(html, /Fixture &lt;unresolved&gt;/);
    assert.match(html, /href="\/subject\/person\/aiv-puglielli"/);
  }
  const f = finder(ctx, names, d);
  const hint = f.document.getElementById(f.input.getAttribute('aria-describedby'));
  assert.match(hint.textContent, /1 of 2 names/);
  f.search('unresolved');
  assert.equal(f.rows().length, 1);
  assert.equal(f.rows()[0].querySelector('a'), null);
  assert.equal(f.rows()[0].textContent, 'Fixture <unresolved>');
  assert.equal(f.status.textContent, 'Showing 1 of 2 names. Vote totals are unchanged.');
  f.search('Greens');
  assert.equal(f.rows().length, 1);
  assert.match(f.rows()[0].textContent, /Aiv Puglielli/);
  assert.match(hint.textContent, /1 of 2 names/);
  assert.equal(finder(ctx, {aye: names.aye, no: []}, {ayes:1, noes:0}).input.hasAttribute('aria-describedby'), false);
});
