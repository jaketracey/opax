import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { readFile } from 'node:fs/promises';
import { renderReport, reportPreview } from '../src/report-records.ts';

const read = async name => JSON.parse(await readFile(new URL('../public/agency-reports/' + name, import.meta.url)));
const { documents } = await read('index.json');
const { facts } = await read('facts-vic.json');
function report(id) {
  const record = documents.find(d => d.id === id);
  const rows = facts.filter(f => f.report_id === id);
  return {
    report_type: 'agency_report', record, publisher: {}, title: record.agency, body: record.agency,
    year: record.reporting_year, snippet: rows[0].quote, citation: { document: record.agency, url: record.source_url },
    facts: rows, tables: [], caveats: [],
  };
}
const page = r => new JSDOM(renderReport(r)).window.document;

test('scanned figures link to physical PDF pages and distinguish OCR text from print', () => {
  for (const [issuer, paper, amount] of [['game-management-authority', 10505, 'NIL'], ['victorian-fisheries-authority', 10508, '0']]) {
    const r = report(`vic-${issuer}-2025-26-tabled-paper-${paper}`);
    const doc = page(r);
    assert.match(reportPreview(r), /OCR/);
    const fact = doc.querySelector('#figure-1');
    assert.equal(fact.querySelector('.rr-fact-value').textContent, amount);
    assert.equal(fact.querySelector('q').textContent, r.facts[0].quote);
    assert.match(fact.querySelector('.rr-quote-label').textContent, /scan.*OCR/i);
    assert.match(fact.textContent, /checked against the page image/i);
    assert.equal(fact.querySelector('.rr-cite').textContent, 'PDF page 1');
    assert.equal(fact.querySelector('.rr-cite').href, r.record.source_url + '#page=1');
  }
});

test('financial headlines retain the printed scale and flag scans before opening the quote', () => {
  const r = report('vic-victorian-convention-and-event-trust-2025-26-annual-report');
  const doc = page(r);
  assert.match(reportPreview(r), /OCR/);
  const head = doc.querySelector('.rr-glance');
  assert.match(head.textContent, /157,703 thousand/);
  assert.match(head.textContent, /OCR/);
  assert.equal(head.querySelector('a').href, r.record.source_url + '#page=29');
  const jumps = Array.from(head.querySelectorAll('a[href^="#"]'));
  assert.deepEqual(jumps.map(a => a.hash), ['#figure-3', '#figure-1']);
  for (const a of jumps) {
    const target = doc.querySelector(a.hash);
    assert.ok(a.textContent.includes(target.querySelector('.rr-fact-label').textContent));
    assert.equal(target.getAttribute('tabindex'), '-1');
  }
  assert.equal(doc.querySelector('#figure-4 q').textContent, r.facts[3].quote);
  assert.doesNotMatch(doc.querySelector('#figure-4').textContent, /Printed as/);
});

test('the individual figure determines the scan and verification labels even on a mixed PDF', () => {
  const r = report('vic-public-interest-monitor-2025-26-annual-report');
  const [first] = r.facts;
  r.facts = [
    { ...first, id: r.record.id + '#2', extraction: undefined },
    { ...first, extraction: { ...first.extraction, check: 'both_readers_agree' } },
  ];
  const doc = page(r);
  assert.doesNotMatch(reportPreview(r), /OCR/);
  assert.doesNotMatch(doc.querySelector('#figure-2').textContent, /OCR|checked against the page image/i);
  assert.match(doc.querySelector('#figure-2').textContent, /Printed as/);
  assert.match(doc.querySelector('#figure-1').textContent, /OCR/);
  assert.doesNotMatch(doc.querySelector('#figure-1').textContent, /checked against the page image/i);
  assert.match(doc.querySelector('#figure-1').textContent, /conflicting dates/);
});
