import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { withheldHTML, mountWithheld } from '../public/suppliers.js';

function notice(i) {
  return {
    id: 'CN' + (1000 + i), title: 'Reference ' + i, amount: i,
    agency: i === 41 ? 'Works & Water' : 'Example agency',
    status: i === 41 ? 'value_under_review' : 'cancelled_at_source',
    caveat: i === 41 ? 'Check CN1041-A7 <original>.' : 'Cancelled by the publisher.',
    link_scope: 'source_register',
  };
}

function render(t, rows, sectionId) {
  const ids = new Map([['Works & Water', 'a-works']]);
  const dom = new JSDOM(withheldHTML(rows, ids, sectionId));
  t.after(() => dom.window.close());
  return dom.window.document;
}

test('short lists stay inline and missing references do not create phantom pages', t => {
  assert.equal(withheldHTML([null, {}]), '');
  const doc = render(t, [null, {}, ...Array.from({length: 20}, (_, i) => notice(i))]);
  assert.equal(doc.querySelectorAll('.supplier-withheld-row').length, 20);
  assert.equal(doc.querySelector('input, button'), null);
});

test('only one page of excluded notices is rendered and every source stays in order', t => {
  const rows = Array.from({length: 41}, (_, i) => notice(i + 1));
  const doc = render(t, rows, 'agency-withheld');
  const section = doc.querySelector('#agency-withheld');
  const visible = () => Array.from(section.querySelectorAll('.ui-source-link'), link => new URL(link.href).searchParams.get('keyword'));
  assert.deepEqual(visible(), rows.slice(0, 20).map(row => row.id));
  mountWithheld(doc, rows);
  const next = section.querySelector('[data-withheld-next]');
  const prev = section.querySelector('[data-withheld-previous]');
  assert.ok(prev.disabled);
  const all = visible();
  next.click();
  all.push(...visible());
  next.click();
  all.push(...visible());
  assert.deepEqual(all, rows.map(row => row.id));
  assert.ok(next.disabled);
  assert.equal(doc.activeElement, prev);
  assert.match(section.querySelector('[role=status]').textContent, /^41 of 41$/);
  prev.click();
  assert.equal(visible()[0], 'CN1021');
});

test('filtering covers all pages and keeps the reason, agency and source with each result', t => {
  const rows = [null, {}, ...Array.from({length: 41}, (_, i) => notice(i + 1))];
  const doc = render(t, rows);
  const input = doc.querySelector('input');
  assert.ok(input);
  mountWithheld(doc, rows, new Map([['Works & Water', 'a-works']]));
  const filter = value => {
    input.value = value;
    input.dispatchEvent(new doc.defaultView.Event('input'));
  };
  const next = doc.querySelector('[data-withheld-next]');
  next.click();
  input.focus();
  for (const query of ['  cn1041  ', 'works & water', 'held for review', 'CN1041-A7']) {
    filter(query);
    assert.equal(doc.querySelectorAll('.supplier-withheld-row').length, 1);
    assert.equal(doc.activeElement, input);
    assert.equal(doc.querySelector('[role=status]').textContent, '1 matching notice');
    assert.ok(next.hidden);
    assert.match(doc.querySelector('.supplier-withheld-row').textContent, /Value held for review\. Check CN1041-A7 <original>\./);
    assert.ok(doc.querySelector('a[href="/subject/agency/a-works"]'));
    assert.match(doc.querySelector('.ui-source-link').href, /keyword=CN1041$/);
    assert.ok(next.disabled);
  }
  filter('missing');
  assert.equal(doc.querySelectorAll('.supplier-withheld-row').length, 0);
  assert.match(doc.querySelector('[role=status]').textContent, /No .*match/);
  filter('cancelled');
  assert.match(doc.querySelector('[role=status]').textContent, /1–20 of 40/);
  next.click();
  assert.equal(doc.querySelectorAll('.supplier-withheld-row').length, 20);
  assert.ok(next.disabled);
  filter('');
  assert.match(doc.querySelector('[role=status]').textContent, /1–20 of 41/);
  assert.equal(next.disabled, false);
  assert.equal(next.hidden, false);
  assert.match(doc.querySelector('.ui-source-link').href, /keyword=CN1001$/);
});
