import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const data = name => JSON.parse(readFileSync(new URL(`../public/graph/${name}.json`, import.meta.url), 'utf8'));

test('released ECQ Greens totals exclude the separately registered Green Shirts third party', () => {
  const graph = data('money.qld');
  const greens = graph.nodes.find(n => n.id === 'party:Greens');
  // ECQ source CSV: 20 third-party rows, $35,247.14, all in FY2020-21.
  assert.equal(greens.total, 7355224);
  assert.equal(greens.count, 2915);
  assert.deepEqual(greens.byYear['2020'], [321468, 406]);
  assert.deepEqual(greens.byYear['2026'], [112021, 14], 'newer released receipts survive the historical correction');
});

test('both published AEC rosters retain the Ltd and Trust as separate source entities', () => {
  for (const file of ['aec-extras', 'campaigners']) {
    const entities = data(file).entities;
    const ltd = entities.find(e => e.name === "Pauline Hanson's One Nation Ltd");
    const trust = entities.find(e => e.name === "Pauline Hanson's One Nation Trust");
    assert.ok(ltd, file);
    assert.ok(trust, file);
    assert.deepEqual(ltd.years, [['1998-99', 4176966, 3856331, 277643, null, null]]);
    assert.deepEqual(trust.years, [['1998-99', 2432937, 2385848, 46000, null, null]]);
    assert.equal(trust.peak, 2432937);
  }
});

test('published party figures separate Australian Christians and CDP and count each itemised receipt once', () => {
  const parties = data('aec-extras').parties;
  const christians = parties['Australian Christians'];
  const cdp = parties['Christian Democratic Party (Fred Nile Group)'];
  assert.ok(cdp);
  const year = (party, fy) => party.returns.find(row => row[0] === fy);
  assert.equal(year(christians, '2021-22')[1], 291244);
  assert.equal(year(cdp, '2021-22')[1], 991795);
  assert.equal(year(christians, '2007-08'), undefined, 'WA CDP returns are not Australian Christians predecessors');
  assert.equal(year(cdp, '2007-08')[1], 1205315);
  assert.equal(year(christians, '2011-12')[1], 122064);
  assert.equal(year(cdp, '2011-12')[1], 873863);
  const earliest = year(cdp, '1998-99');
  assert.equal(earliest[4], 9, 'all nine disclosed headline returns remain');
  assert.equal(earliest[5], 202861, 'itemised donations are not multiplied by nine');
  assert.equal(earliest[7], 273656, 'the same applies to separately labelled public funding');
});

test('off-map Queensland catalogues exclude donors supported only by Green Shirts gifts', () => {
  for (const file of ['donor-index', 'donor-disclosures']) {
    for (const label of ['Queensland Seafood Industry Association', 'Grand Hotel Clermont']) {
      assert.ok(!data(file).donors.some(n => n.jurisdiction === 'qld' && n.label === label), file);
    }
  }
});

test('corrected graph metadata is at least as recent as the audit', () => {
  for (const file of ['aec-extras', 'campaigners', 'money.qld']) {
    assert.ok(data(file).meta.generated >= '2026-12-05');
  }
});
