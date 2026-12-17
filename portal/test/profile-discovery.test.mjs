import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {profileLead} from '../public/profile-jurisdictions.js';
import {workerFetch} from './helpers/worker-fetch.mjs';

const people = JSON.parse(readFileSync(new URL('../public/parliamentarians.json', import.meta.url), 'utf8')).people;
const pilots = [
  ['sue-higginson', 'Sue Higginson', 'NSW Legislative Council', 'memberId=2268'],
  ['peter-khalil', 'Peter Khalil', 'House of Representatives', 'MPID=101351'],
  ['fatima-payman', 'Fatima Payman', 'Western Australia', 'MPID=300707'],
  ['mehreen-faruqi', 'Mehreen Faruqi', 'NSW Legislative Council', 'MPID=250362'],
];
const controls = ['emma-hurst', 'josh-burns', 'slade-brockman', 'david-shoebridge'];
const get = async path => {
  const page = await workerFetch('/subject/person/' + path);
  assert.equal(page.status, 200, path);
  return new JSDOM(await page.text()).window.document;
};

test('the four search pilots keep their existing canonical, sourced opening and descriptive title', async () => {
  for (const [slug, name, chamber, profile] of pilots) {
    const doc = await get(slug);
    assert.equal(doc.querySelector('link[rel="canonical"]').href, 'https://opax.com.au/subject/person/' + slug);
    assert.ok(doc.title.includes(name) && doc.title.length <= 65);
    assert.match(doc.title, /speeches/i);
    assert.equal(doc.querySelector('meta[property="og:title"]').content, doc.title);
    const intro = doc.querySelector('#prerender > .subject-head + .profile-lead');
    const description = doc.querySelector('meta[name="description"]').content;
    assert.ok(intro.textContent.startsWith(description));
    assert.ok(description.includes(name) && description.includes(chamber) && /speeches/i.test(description));
    assert.equal(doc.querySelector('meta[property="og:description"]').content, description);
    assert.ok(intro.querySelector('a').href.endsWith(profile));
    assert.equal(doc.querySelectorAll('.profile-lead').length, 1);
    assert.ok(intro.nextElementSibling.matches('.growth-ask'));
    if (slug === 'sue-higginson') assert.doesNotMatch(doc.title + description, /senator|federal|sitting|current/i);
    else assert.match(description, /vot(?:es|ed)/);
  }
});

test('no lead leaks to another identity, a stale roster, a print or an unattributed page', async () => {
  assert.deepEqual(people.filter(p => profileLead(p)?.title).map(p => p.name).sort(), pilots.map(row => row[1]).sort());
  for (const [,name] of pilots) {
    const p = people.find(row => row.name === name);
    for (const change of [{pid:'other'}, {name:'Another member'}, {chambers:['vic_lc']}, {speech_scope:{}}, {speeches:0}])
      assert.equal(profileLead({...p,...change}), null);
    if (p.pid) {
      assert.equal(profileLead({...p, current:false}), null);
      assert.equal(profileLead({...p, representation:[]}), null);
    }
  }
  for (const slug of [...controls, 'sue-higginson?attribution=unattributed']) {
    const doc = await get(slug);
    assert.equal(doc.querySelector('.profile-lead'), null, slug);
  }
});

test('the reviewed speech comparison is a related link, outside the title experiment', async () => {
  const doc = await get('henry-pike');
  const link = doc.querySelector('#prerender > .profile-lead a');
  assert.equal(link.getAttribute('href'), '/explainers/henry-pike-negative-gearing');
  assert.match(link.textContent, /negative gearing in 2024 and 2026/);
  assert.doesNotMatch(doc.title + doc.querySelector('meta[name="description"]').content, /negative gearing/);
});
