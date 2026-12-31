import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {build} from 'esbuild';
import {workerFetch} from './helpers/worker-fetch.mjs';
import {shortDate} from '../public/format.js';

const root = '/money/political-donations';
const file = name => readFileSync(new URL('../public/graph/'+name, import.meta.url), 'utf8');
const data = JSON.parse(file('political-donations.json'));
const dollars = n => '$'+n.toLocaleString('en-AU');
const page = async path => {
  const response = await workerFetch(path);
  return {response, doc: new JSDOM(await response.text()).window.document};
};

test('each year adds up across parties, donors and the download', () => {
  for (const y of data.years) {
    assert.equal(y.parties.reduce((n,p) => n+p.total, 0), y.total, y.year);
    for (const d of y.donors) assert.equal(d.to.reduce((n,[,v]) => n+v, 0), d.total);
    const rows = file(`political-donations-${y.year}.csv`).trim().split('\n').slice(1);
    assert.equal(rows.length, y.count);
    assert.equal(rows.reduce((n,r) => n+Number(r.match(/,(\d+),(?:yes)?,\d+$/)[1]), 0), y.total);
  }
});

test('the main page shows the newest year in server HTML, with its donors, parties and download', async () => {
  const {response, doc} = await page(root);
  const y = data.years[0];
  assert.equal(response.status, 200);
  assert.equal(doc.querySelectorAll('h1').length, 1);
  assert.match(doc.querySelector('h1').textContent, new RegExp(y.year.replace('-','–')));
  assert.equal(doc.querySelectorAll('#donors tbody tr').length, 50);
  assert.equal(doc.querySelectorAll('#parties tbody tr').length, y.parties.length);
  assert.ok(doc.querySelector('#donors tbody').textContent.includes(dollars(y.donors[0].total)));
  assert.ok(doc.querySelector(`#donors a[download][href$="-${y.year}.csv"]`));
  assert.equal(doc.querySelector('link[rel=canonical]').href, 'https://opax.com.au'+root);
});

test('a year has its own page, and the newest year points at the main page', async () => {
  const [now, last] = data.years;
  assert.equal((await page(`${root}/${last.year}`)).doc.querySelector('link[rel=canonical]').href, `https://opax.com.au${root}/${last.year}`);
  assert.equal((await page(`${root}/${now.year}`)).doc.querySelector('link[rel=canonical]').href, 'https://opax.com.au'+root);
  assert.equal((await page(root+'/1999-00')).response.status, 404);
});

test('CSV row references belong to the dated export even when the AEC replaces the ZIP', async () => {
  const stamp = shortDate(data.downloaded);
  for (const path of [root, root + '/' + data.years.at(-1).year]) {
    const {doc} = await page(path);
    const download = doc.querySelector('#donors a[download]');
    const note = doc.getElementById(download.getAttribute('aria-describedby')).textContent;
    assert.ok(note.includes('Detailed Receipts.csv') && note.includes(stamp));
    assert.match(note, /header as row 1/);
    assert.match(note, /revise returns and reorder rows/);
    assert.match(note, /separate donations/);
    const source = doc.querySelector('#counting a[href="' + data.source_url + '"]');
    assert.match(source.textContent, /Latest annual returns/);
    assert.ok(doc.querySelector('#cite').textContent.includes('file dated ' + stamp));
  }
});

test('the annual list explains the ledger selection, excludes public funding and keeps the chosen year', async () => {
  for (const y of [data.years[0],data.years.at(-1)]) {
    const {doc}=await page(root+'/'+y.year);
    const counting=doc.getElementById('counting');
    assert.match(counting.textContent,/Both views exclude public electoral funding/);
    assert.match(counting.textContent,/selection of parties/);
    const link=new URL(counting.querySelector('a[href^="/money/receipts"]').getAttribute('href'),'https://opax.test');
    assert.equal(link.searchParams.get('jur'),'federal');
    assert.equal(link.searchParams.get('from'),y.year.slice(0,4));
    assert.equal(link.searchParams.get('to'),y.year.slice(0,4));
    assert.equal(link.searchParams.has('receipt'),false);
  }
});

test('the AEC amendment belongs only to the reviewed 2024–25 snapshot', async () => {
  // Render different snapshots directly because the Worker caches its annual file.
  const built = await build({entryPoints: [new URL('../src/political-donations.ts', import.meta.url).pathname],
    bundle: true, format: 'esm', write: false});
  const {politicalDonationsPage} = await import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].contents).toString('base64'));
  const year = {...data.years.find(y => y.year === '2024-25'), total: 116639571, count: 1692, donor_count: 891};
  const render = (overrides = {}, downloaded = '2026-09-14') => politicalDonationsPage(null,
    {...data, downloaded, years: [{...year, ...overrides}]}, {}).prerender;
  const doc = new JSDOM(render()).window.document;
  const note = doc.querySelector('.ui-page-head a[href="https://transparency.aec.gov.au/AnnualPoliticalParty/ReturnDetail?returnId=84097"]').closest('p');
  assert.match(note.textContent, /22 Dec 2026.*amended return/);
  assert.match(note.textContent, /party-reported donations.*\$116,662,571, a net increase of \$23,000/);
  assert.ok(doc.querySelector('#years').textContent.includes('$116,639,571'));
  assert.doesNotMatch(render({}, '2026-12-22'), /returnId=84097/);
  for (const change of [{year:'2023-24'}, {total:116662571}, {count:1693}, {donor_count:892}]) {
    assert.doesNotMatch(render(change), /returnId=84097/);
  }
});

test('a name in the bulk file is distinguished from the name on the original return', async () => {
  const {doc} = await page(root + '/2024-25');
  const parties = doc.querySelector('#parties').textContent;
  assert.doesNotMatch(parties, /return was lodged as/);
  for (const p of data.years.find(y => y.year === '2024-25').parties) {
    if (p.lodged_as) assert.ok(parties.includes('The AEC file lists this party as ' + p.lodged_as));
  }
});

test('a year whose largest receipt has no type says so beside the ranking', async () => {
  const lede = (await page(root+'/2011-12')).doc.querySelector('.ui-lede').textContent;
  assert.match(lede, /leaves out \$4\.8 million from Labor Holdings Pty Ltd to Labor/);
  assert.match((await page(root+'/2008-09')).doc.querySelector('.ui-lede').textContent, /leaves out \$2\.7 million from Altum/);
  assert.doesNotMatch((await page(root)).doc.querySelector('.ui-lede').textContent, /leaves out/);
});

test('readers can change financial year before the donor list without JavaScript', async () => {
  for (const at of [0, 1, data.years.length - 1]) {
    const {doc} = await page(at ? root + '/' + data.years[at].year : root);
    const picker = doc.querySelector('nav[aria-label="Donation years"] details');
    assert.equal(picker.querySelector('summary').textContent, 'Change financial year');
    assert.ok(picker.compareDocumentPosition(doc.querySelector('#donors')) & doc.defaultView.Node.DOCUMENT_POSITION_FOLLOWING);
    assert.equal(picker.querySelector('[aria-current="page"]').textContent, data.years[at].year.replace('-', '–'));
    const paths = elements => [...elements].map(a => a.getAttribute('href'));
    assert.deepEqual(paths(picker.querySelectorAll('a')), [...paths(doc.querySelectorAll('#years tbody a')), '#years']);
    assert.equal(picker.querySelectorAll('a').length, data.years.length);
    assert.equal(!!picker.querySelector('a[href="'+root+'"]'), at !== 0);
  }
});
