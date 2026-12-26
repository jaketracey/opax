import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {workerFetch} from './helpers/worker-fetch.mjs';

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
