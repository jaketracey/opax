import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import * as seats from '../public/member-seats.js';
import * as browser from '../public/electorates.js';
import {workerFetch} from './helpers/worker-fetch.mjs';

const read = path => JSON.parse(readFileSync(new URL('../public' + path, import.meta.url)));
const manifest = read('/electorates/manifest.json');
const {people} = read(manifest.people_url);
const roster = read('/parliamentarians.json').people;
const profile = name => roster.find(p => p.name === name);
const originals = (person, member, sources = manifest.sources) => seats.memberRosterSources(person, member, sources);

test('narrow member pages let roster facts and vote figures stack and long titles wrap', () => {
  const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
  assert.match(css, /\.subject-person \.subject-head \.ui-sheet-facts\s*\{\s*grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(css, /\.subject-person \.votes-tiles\s*\{\s*grid-template-columns: repeat\(auto-fit, minmax\(min\(100%, 5rem\), 1fr\)\)/);
  assert.match(css, /\.subject-person #subject-votes \.dt-value > a[^{]*\{\s*overflow-wrap: anywhere/);
});

test('the profile links only to the list in its dated chamber roster, plus a distinct official biography', () => {
  const seen = new Set();
  for (const row of read(manifest.index_url).electorates) {
    if (!['nsw', 'vic'].includes(row.jurisdiction) || row.representation_status !== 'verified') continue;
    const detail = read(row.detail_url);
    const list = detail.rosters.find(r => r.as_of === row.representation_as_of);
    for (const {person} of row.representatives) {
      const member = seats.findPerson(people, person.name);
      if (!member) continue; // Ambiguous across jurisdictions. No new identity joins.
      const p = profile(person.name) ?? {states: [row.jurisdiction], chambers: [row.chamber], pid: person.legacy_person_id || person.person_id};
      const links = originals(p, member);
      assert.deepEqual(browser.memberRosterSources(p, member, manifest.sources), links);
      assert.equal(links[0]?.href, detail.sources[list.sources[0]].url, person.name);
      assert.match(links[0].label, row.chamber.endsWith('_lc') ? /Council/ : /Assembly/);
      assert.deepEqual(links.map(l => l.href), [...new Set([links[0].href, member.source_url].filter(Boolean))]);
      seen.add(row.chamber);
    }
  }
  assert.deepEqual([...seen].sort(), ['nsw_la','nsw_lc','vic_la','vic_lc']);
});

test('ambiguous identities, sources and stale or unrelated records cannot supply a profile link', () => {
  const p = profile('Mark Banasiak');
  const member = seats.findPerson(people, p.name);
  const source = manifest.sources.find(s => member.sources.includes(s.source_id) && s.label.includes('Council'));
  for (const other of [null, {...member, sources: []}, {...member, electorates: []},
    {...member, electorates: [...member.electorates, ...member.electorates]},
    {...member, electorates: member.electorates.map(s => ({...s, current: false}))}]) {
    assert.deepEqual(originals(p, other), []);
  }
  assert.deepEqual(originals({...p, chambers: ['senate']}, member), []);
  assert.deepEqual(originals({...p, pid: 'different'}, member), []);
  for (const sources of [null, [source, source], [{...source, fetched_at: '2026-09-26'}],
    [{...source, label: 'Legislative Assembly list'}], [{...source, url: 'https://www.parliament.nsw.gov.au.invalid/list.pdf'}]]) {
    assert.deepEqual(originals(p, member, sources), []);
  }
});

test('the Worker exposes each original in the profile source sheet even without JavaScript', async () => {
  for (const [slug, name] of [['mark-banasiak', 'Mark Banasiak'], ['ryan-batchelor', 'Ryan Batchelor'], ['adam-pulford', 'Adam Pulford']]) {
    const response = await workerFetch('/subject/person/' + slug);
    assert.equal(response.status, 200);
    const doc = new JSDOM(await response.text()).window.document;
    const links = [...doc.querySelectorAll('.subject-head .ui-sheet-originals a')];
    assert.ok(links.length, name);
    const member = seats.findPerson(people, name);
    const p = profile(name) ?? {states: ['vic'], chambers: ['vic_la']};
    assert.deepEqual(links.map(a => a.href), originals(p, member).map(l => l.href));
    assert.ok(links.every(a => a.rel === 'noopener' && a.target === '_blank'));
  }
});
