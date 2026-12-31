import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { renderReport } from '../src/report-records.ts';

function render(headline) {
  const report = {
    report_type: 'annual_report', title: 'Example Annual Report', year: '2025-26',
    record: {}, publisher: {}, tables: [], caveats: [], headline,
  };
  return new JSDOM(renderReport(report)).window.document;
}

const contracts = { contracts: 0, new_contracts: 3, ongoing_contracts: 8, expenditure_thousands: 674, codename: 'payments' };

test('a reported zero that disagrees with the breakdown stays visible beside the source', () => {
  const doc = render({ non_consultancy: contracts });
  const card = doc.querySelector('.rr-glance');
  assert.match(card.textContent, /\$674,000/);
  assert.doesNotMatch(card.textContent, /0 contracts/);
  const jump = card.querySelector('a');
  assert.equal(jump?.hash, '#non-consultancy-contracts');
  const section = doc.querySelector(jump.hash);
  assert.deepEqual(Array.from(section.querySelectorAll('dd'), el => el.textContent).slice(1), ['0', '3', '8']);
  assert.match(section.textContent, /The table reports 0 contracts. The new and ongoing counts add up to 11\./);
  assert.equal(new URL(section.querySelector('a').href).searchParams.get('system.codename'), 'payments');
});

test('a missing total stays unknown even with two numeric counts', () => {
  const doc = render({ non_consultancy: { ...contracts, contracts: null } });
  assert.match(doc.querySelector('.rr-glance').textContent, /Total count not stated/);
  assert.match(doc.querySelector('#non-consultancy-contracts').textContent, /ContractsNot stated/);
  assert.doesNotMatch(doc.body.textContent, /0 contracts|11 contracts|add up to|differs from/);
});

test('each contract type links to its own breakdown and keeps an independent unit warning', () => {
  const doc = render({
    consultancy: { ...contracts, contracts: 18, new_contracts: 6, ongoing_contracts: 10, scale_check: 'Check unit' },
    non_consultancy: { ...contracts, contracts: 125, new_contracts: 52, ongoing_contracts: 76 },
  });
  assert.deepEqual(Array.from(doc.querySelectorAll('.rr-glance a'), el => el.hash), ['#consultancy-contracts', '#non-consultancy-contracts']);
  assert.match(doc.querySelector('.rr-glance').textContent, /Expenditure unit unclear/);
  assert.match(doc.querySelector('#consultancy-contracts').textContent, /18 contracts. The new and ongoing counts add up to 16\./);
  assert.match(doc.querySelector('#non-consultancy-contracts').textContent, /125 contracts. The new and ongoing counts add up to 128\./);
});

test('matching totals and incomplete breakdowns keep their original counts without a warning', () => {
  const doc = render({
    consultancy: { ...contracts, new_contracts: 0, ongoing_contracts: 0 },
    non_consultancy: { ...contracts, contracts: 2, new_contracts: null },
  });
  assert.match(doc.querySelector('.rr-glance').textContent, /0 contracts.*2 contracts/);
  assert.doesNotMatch(doc.body.textContent, /add up to|differs from|Total count not stated/);
});

const spending = {
  ...contracts, contracts: 11, expenditure_thousands: 1,
  new_expenditure_thousands: 84, ongoing_expenditure_thousands: 31,
};

test('a spending discrepancy links the published total to the printed amounts and unit', () => {
  const doc = render({ consultancy: spending });
  const card = doc.querySelector('.rr-glance');
  assert.match(card.textContent, /\$1,000.*11 contracts/);
  assert.match(card.querySelector('a')?.textContent ?? '', /spending differs/);
  const section = doc.querySelector(card.querySelector('a').hash);
  assert.match(section.textContent, /new contracts \(84\).*ongoing contracts \(31\).*add up to 115/i);
  assert.match(section.textContent, /thousands of dollars.*GST/);
  assert.doesNotMatch(section.textContent, /\$115,000/);
  assert.equal(new URL(section.querySelector('a').href).searchParams.get('system.codename'), 'payments');
});

test('spending, counts and unclear units can all require checks on the same table', () => {
  const doc = render({ non_consultancy: { ...spending, contracts: 0, scale_check: 'check' } });
  const card = doc.querySelector('.rr-glance');
  assert.equal(card.querySelectorAll('a').length, 1);
  assert.match(card.textContent, /Expenditure unit unclear/);
  assert.match(card.textContent, /count and spending differ/);
  const section = doc.querySelector('#non-consultancy-contracts');
  assert.match(section.textContent, /counts add up to 11/);
  assert.match(section.textContent, /add up to 115/);
  assert.doesNotMatch(section.textContent, /\$1,000|\$84,000|\$31,000|\$115,000/);
});

test('a one-unit gap or incomplete components do not trigger a spending warning', () => {
  const doc = render({
    consultancy: { ...spending, expenditure_thousands: 114 },
    non_consultancy: { ...spending, new_expenditure_thousands: null },
  });
  assert.equal(doc.querySelectorAll('.rr-glance a').length, 0);
  assert.match(doc.querySelector('#consultancy-contracts').textContent, /new contracts \(84\).*ongoing contracts \(31\)/i);
  assert.doesNotMatch(doc.body.textContent, /spending differs|add up to|\(null\)/);
});

test('a missing count remains explicit when spending also needs checking', () => {
  const doc = render({ consultancy: { ...spending, contracts: null } });
  assert.match(doc.querySelector('.rr-glance').textContent, /Total count not stated.*spending differs/);
  assert.match(doc.querySelector('#consultancy-contracts').textContent, /ContractsNot stated.*add up to 115/);
});
