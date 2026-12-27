import test from 'node:test';
import { JSDOM } from 'jsdom';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

// /expense-categories.json is authored editorial copy (no export writes it). Two IPEA licences
// apply to it: the definitions draw on ipea.gov.au (CC BY 4.0) and the category names and figures
// come from the quarterly datasets on data.gov.au (CC BY 3.0 AU).
const defs = JSON.parse(await readFile(new URL('../public/expense-categories.json', import.meta.url), 'utf8'));
const app = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
const IPEA = 'Independent Parliamentary Expenses Authority © Commonwealth of Australia';
const BY4 = 'https://creativecommons.org/licenses/by/4.0/';
const BY3AU = 'https://creativecommons.org/licenses/by/3.0/au/';

test('the note names both IPEA licences, each with its attribution and licence link', () => {
  const {meta} = defs;
  const byLicence = Object.fromEntries(meta.licences.map(l => [l.licence, l]));
  assert.deepEqual(Object.keys(byLicence).sort(), ['CC BY 3.0 AU', 'CC BY 4.0']);
  assert.equal(byLicence['CC BY 4.0'].licence_url, BY4);
  assert.match(byLicence['CC BY 4.0'].url, /^https:\/\/www\.ipea\.gov\.au\//);
  assert.equal(byLicence['CC BY 3.0 AU'].licence_url, BY3AU);
  assert.match(byLicence['CC BY 3.0 AU'].url, /^https:\/\/data\.gov\.au\//);
  for (const l of meta.licences) {
    assert.equal(l.attribution, IPEA);
    for (const part of [l.work, `${l.attribution}, licensed ${l.licence} (${l.licence_url})`])
      assert.ok(meta.licence_note.includes(part), part);
  }
  // the top-level pair describes meta.source, the explanatory notes on ipea.gov.au
  const own = meta.licences.find(l => l.url === meta.source_url);
  assert.deepEqual([meta.licence, meta.licence_url], [own.licence, own.licence_url]);
});

test('/expenses renders the note with working links to both works and both licences', async () => {
  const { $ } = await glossaryPage();
  const body = $('expenses-defs');
  const section = body.innerHTML.split('<h2 class="ui-section-title">Sources and licences</h2>')[1];
  assert.ok(section, 'the sources section renders');
  const links = [...section.matchAll(/<a href="([^"]+)" rel="([^"]+)" target="_blank">([^<]+)<\/a>/g)]
    .map(([, href, rel, label]) => [href, rel, label]);
  const notes = defs.meta.licences.find(l => l.licence === 'CC BY 4.0');
  const data = defs.meta.licences.find(l => l.licence === 'CC BY 3.0 AU');
  assert.deepEqual(links, [
    [notes.url, 'noopener', `${notes.work} ↗︎`],
    [BY4, 'license noopener', 'CC BY 4.0 ↗︎'],
    [data.url, 'noopener', `${data.work} ↗︎`],
    [BY3AU, 'license noopener', 'CC BY 3.0 AU ↗︎'],
  ]);
  assert.ok(section.includes('Independent Parliamentary Expenses Authority © Commonwealth of Australia, licensed <a'));
  assert.doesNotMatch(section, /\(https?:/, 'no bare licence URL is left in the text');
});

async function glossaryPage(failFirst = false) {
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const { window } = new JSDOM(html, { url: 'https://opax.com.au/expenses?category=Other&keep=yes' });
  const { document } = window;
  const $ = id => document.getElementById(id);
  $('panel-expenses').hidden = false;
  const context = {
    $, URL, location: window.location, history: window.history, initTermTips: () => {},
    fetch: async () => {
      if (failFirst) { failFirst = false; return { ok: false }; }
      return { ok: true, json: async () => structuredClone(defs) };
    },
  };
  const pick = re => app.match(re)?.[0] ?? assert.fail(`app.js lost ${re}`);
  runInNewContext([
    pick(/function esc\(s\) \{[\s\S]*?\n\}/), pick(/function safeUrl\(u\) \{[\s\S]*?\n\}/),
    pick(/let expenseDefs = null;[\s\S]*?\nfunction termTipDef\(trigger\) \{[\s\S]*?\n\}/),
    pick(/async function renderExpenseGlossary[\s\S]*?\nfunction licenceNoteHTML\(meta\) \{[\s\S]*?\n\}/),
    'this.render = renderExpenseGlossary; this.tip = termTipDef;',
  ].join('\n'), context);
  await context.render('Other');
  return { $, window, context, names: () => [...document.querySelectorAll('.defs h3')].map(h => h.textContent) };
}

test('a category opens its exact definition, with a route back to the full list and both licences', async () => {
  const { $, window, names, context } = await glossaryPage();
  assert.deepEqual(names(), ['Other']);
  for (const category of defs.categories) {
    const link = context.tip({dataset: {term: category.name}}).action.href;
    const url = new URL(link, window.location);
    assert.equal(url.pathname, '/expenses');
    const requested = url.searchParams.get('category');
    assert.equal(requested, category.name);
    await context.render(requested);
    assert.deepEqual(names(), [category.name]);
  }
  const input = $('expense-filter');
  input.value = 'no possible match here';
  input.dispatchEvent(new window.Event('input'));
  assert.deepEqual(names(), []);
  assert.match($('expense-results').textContent, /No categories/);
  assert.equal(window.document.querySelectorAll('#expenses-defs a[rel~=license]').length, 2);
  assert.equal(window.location.search, '?keep=yes');
  $('expense-clear').click();
  assert.equal(names().length, defs.categories.length);
  assert.equal(window.document.activeElement, input);
  input.value = 'comcar';
  input.dispatchEvent(new window.Event('input'));
  assert.ok(names().includes('COMCAR'));
  assert.ok(names().length < defs.categories.length);
  await context.render();
  assert.equal(names().length, defs.categories.length);
});

test('the glossary retries a failed fetch in place and keeps the selected category', async () => {
  const { $, names } = await glossaryPage(true);
  assert.match($('expenses-defs').textContent, /Try again/);
  await $('expense-retry').onclick();
  assert.deepEqual(names(), ['Other']);
});
