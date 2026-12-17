import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {annualReceipts, matchedGiftGuide, mountDonorAnnual} from '../public/donor-annual.js';
import {receiptSplit} from '../public/donor-disclosure.js';

const render = flows => {
  const dom = new JSDOM('<main></main>');
  const main = dom.window.document.querySelector('main');
  mountDonorAnnual(main, flows);
  return main;
};
const data = JSON.parse(await readFile(new URL('../public/graph/money-receipts.json', import.meta.url)));
const bySource = Map.groupBy(data.edges, edge => edge.source);

test('Fox Group: the two gifts reconcile with the larger Labor receipt figure and stay in their financial year', () => {
  const main = render(bySource.get('donor:fox group'));
  const select = main.querySelector('select');
  assert.equal(select.value, '2024-25');
  assert.match(select.labels[0].textContent, /Financial year/);
  assert.match(main.querySelector('.donor-annual-summary').textContent, /2024–25.*\$1,037,500 in receipts, including \$1,000,000 in donations/);
  const groups = () => [...main.querySelectorAll('tbody')].map(group => [
    group.querySelector('[scope=rowgroup]').textContent,
    ...[...group.rows].map(row => [row.querySelector('[scope=row]').textContent, row.querySelector('td').textContent]),
  ]);
  const [labor, liberal] = groups();
  assert.match(labor[0], /Labor/);
  assert.deepEqual(labor.slice(1), [['Donations','$500,000'], ['Other receipts','$37,500']]);
  assert.match(liberal[0], /Liberal/);
  assert.deepEqual(liberal.slice(1), [['Donations','$500,000']]);
  select.value = '2023-24';
  select.dispatchEvent(new main.ownerDocument.defaultView.Event('change'));
  assert.deepEqual(groups(), [[labor[0], ['Other receipts','$66,000']]]);
  assert.match(main.querySelector('caption').textContent, /2023–24/);
  assert.doesNotMatch(main.innerHTML, /500,000/);
  assert.equal(main.querySelector('a').href, 'https://transparency.aec.gov.au/Download/AllAnnualData');
});

test('refunds, subscriptions and untyped entries are separate, with no public funding, event or legacy amounts', () => {
  const types = {donation_received:[450,2], subscription:[50,1], unspecified:[75,1], public_funding:[900,1]};
  const edge = {
    target:'party:Labor', total:9999, by_type:{donation_received:550, subscription:50, unspecified:75, public_funding:900},
    by_type_year:{'2023-24':types, 'Fadden by-election':{donation_received:[100,1]}},
    donation_exclusions:{by_type:{donation_received:200}, by_type_year:{'2023-24':{donation_received:[200,1]}}},
  };
  const main = render([edge]);
  assert.equal(main.querySelector('select'), null);
  assert.match(main.querySelector('.donor-annual-summary').textContent, /\$575 in receipts, including \$250 in donations/);
  assert.deepEqual([...main.querySelectorAll('tbody tr')].map(row => [row.querySelector('[scope=row]').textContent, row.querySelector('td').textContent]),
    [['Donations','$250'], ['Subscriptions','$50'], ['Type unspecified','$75'], ['Returned or refunded','$200']]);
  assert.equal(render([{target:'party:Labor', total:600}, {target:'party:Liberal', by_type:{public_funding:900}, by_type_year:{'2023-24':{public_funding:[900,1]}}}]).children.length, 0);
});

test('the party name follows the filing period', () => {
  const main = render([{target:'party:Libertarian Party', by_type:{donation_received:800},
    by_type_year:{'2018-19':{donation_received:[800,1]}}}]);
  assert.match(main.querySelector('[scope=rowgroup]').textContent, /Liberal Democratic Party/);
});

test('annual rows reconcile to the independently aggregated federal source totals for donations and all receipts', () => {
  for (const node of data.nodes.filter(n => n.kind === 'donor')) {
    const years = annualReceipts(bySource.get(node.id) || []);
    const split = receiptSplit(node);
    assert.equal(years.reduce((sum, y) => sum + y.total, 0), split.all[0], node.id);
    assert.equal(years.reduce((sum, y) => sum + y.donations, 0), split.donations[0], node.id);
  }
});

test('the named federal gift guide is conditional on the reviewed totals, period and issuer', () => {
  const record = data.nodes.find(x => x.id === 'donor:fox group');
  const guide = matchedGiftGuide(record);
  assert.match(guide.answer, /\$500,000 each.*15 May 2025.*\$37,500 in other receipts/);
  const source = JSDOM.fragment(guide.evidence).querySelector('details a');
  assert.equal(source.href, 'https://transparency.aec.gov.au/Download/AllAnnualData');
  const flows = annualReceipts(bySource.get(record.id)).find(x => x.period === '2024-25');
  assert.deepEqual(flows.rows.map(r => r.split.donations[0]).sort(), [500000,500000]);
  for (const change of [{id:'donor:private'}, {jurisdiction:'vic'}, {label:'Other'}, {by_type_year:{}},
    {by_type_year:{'2024-25':{donation_received:[1037500,4]}}}])
    assert.equal(matchedGiftGuide({...record, ...change}), null);
});
