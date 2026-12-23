import assert from 'node:assert/strict';
import test from 'node:test';
import {JSDOM} from 'jsdom';
import {agencyIds, files} from './fixtures/server-html.mjs';
import {agencyCoreBody} from '../public/record-core-content.js';
import {hydrateRecordCore} from '../public/record-core.js';

function agency(t) {
  const data = structuredClone(files[`/agencies/${agencyIds[0]}.json`]);
  const html = agencyCoreBody(data, '/subject/agency/' + data.id);
  const dom = new JSDOM(`<section id="prerender" data-record-core>${html}</section>`);
  const previous = globalThis.document;
  globalThis.document = dom.window.document;
  t.after(() => { globalThis.document = previous; dom.window.close(); });
  return data;
}

function change(input, value) {
  input.value = value;
  input.dispatchEvent(new input.ownerDocument.defaultView.Event(input.tagName === 'SELECT' ? 'change' : 'input'));
}

test('paging does not search every contract and typing only reads searchable fields once', t => {
  const data = agency(t);
  // Published is searchable but not needed to render the visible rows.
  let reads = 0;
  data.contracts.forEach((row,i) => Object.defineProperty(row,'published',{
    enumerable:true, get() { reads++; return i < 21 ? '2026-05-03' : '2026-06-04'; },
  }));
  const section = document.querySelector('#agency-contracts');
  const input = section.querySelector('input');
  const next = section.querySelector('[data-record-next]');
  const first = section.querySelector('tbody tr');
  hydrateRecordCore('agency', data);
  assert.equal(section.querySelector('tbody tr'), first);
  assert.equal(reads, 0);
  next.click();
  assert.equal(section.querySelectorAll('tbody tr').length, 5);
  assert.equal(reads, 0);

  change(input, '2026-05');
  assert.equal(reads, data.contracts.length);
  assert.match(section.querySelector('[role=status]').textContent, /1–20 of 21/);
  next.click();
  assert.equal(section.querySelectorAll('tbody tr').length, 1);
  assert.match(section.querySelector('tbody a').href, /keyword=CN21$/);
  change(input, '  EXAMPLE CONTRACT 25  ');
  assert.equal(section.querySelectorAll('tbody tr').length, 1);
  assert.match(section.querySelector('tbody a').href, /keyword=CN25$/);
  change(input, 'no such record');
  assert.equal(next.disabled, true);
  change(input, '');
  assert.equal(next.disabled, false);
  assert.equal(section.querySelector('[data-record-previous]').disabled, true);
  assert.equal(section.querySelectorAll('tbody tr').length, 20);
  assert.equal(reads, data.contracts.length);
});

test('paging reuses the supplier order and changing sort keeps the filter and original data intact', t => {
  const data = agency(t);
  const original = structuredClone(data.suppliers);
  let comparisons = 0;
  const last = data.suppliers.at(-1);
  Object.defineProperty(last, 'count', {enumerable:true, get() { comparisons++; return 1; }});
  hydrateRecordCore('agency', data);
  const section = document.querySelector('#agency-suppliers');
  const sort = section.querySelector('select');
  const input = section.querySelector('input');
  const firstName = () => section.querySelector('[data-record-title]').textContent;
  change(sort, 'count_desc');
  assert.ok(comparisons > 0);
  comparisons = 0;
  section.querySelector('[data-record-next]').click();
  assert.equal(firstName(), 'Example Supplier 21 Pty Ltd');
  assert.equal(comparisons, 0, 'page two should not re-sort page one');
  change(input, 'Supplier 1');
  change(sort, 'name_desc');
  assert.equal(firstName(), 'Example Supplier 19 Pty Ltd');
  assert.equal(section.querySelectorAll('tbody tr').length, 11);
  change(input, '');
  assert.equal(firstName(), 'Example Supplier 25 Pty Ltd');
  change(sort, 'name_asc');
  assert.equal(firstName(), 'Example Supplier 1 Pty Ltd');
  assert.deepEqual(data.suppliers, original);
});

test('restored search and sort controls match the rows when the page becomes interactive', t => {
  const data = agency(t);
  const contracts = document.querySelector('#agency-contracts');
  const suppliers = document.querySelector('#agency-suppliers');
  contracts.querySelector('input').value = 'CN25';
  suppliers.querySelector('select').value = 'name_desc';
  hydrateRecordCore('agency', data);
  assert.match(contracts.querySelector('[role=status]').textContent, /1–1 of 1/);
  assert.match(contracts.querySelector('tbody a').href, /keyword=CN25$/);
  assert.equal(contracts.querySelector('[data-record-next]').disabled, true);
  assert.equal(suppliers.querySelector('[data-record-title]').textContent, 'Example Supplier 25 Pty Ltd');
});
