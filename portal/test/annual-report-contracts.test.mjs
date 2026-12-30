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
