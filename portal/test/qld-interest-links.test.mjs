import {personUrl} from '../public/canonical-urls.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
import {interestHref, interestPerson} from '../../scripts/build_search_catalog.mjs';
import {searchCatalog} from '../src/catalog-search.ts';

test('speaker-only names keep the official source unless a canonical profile exists', () => {
  // An invented name: no roster row prints it or carries it as a full name (a real
  // surname row such as 'Leahy' now answers to its full name 'Ann Leahy').
  const register = {name: 'Wendell Ostrander-Quill', jurisdiction: 'qld', source_url: 'https://register.example/qld.pdf'};
  const speakers = new Set(['Wendell Ostrander-Quill']);
  assert.equal(interestHref(register, null, speakers), register.source_url);
  assert.equal(interestHref({...register, name: 'wendell ostrander-quill'}, null, speakers), register.source_url);
  assert.equal(interestHref({...register, name: 'Unknown Member'}, null, speakers), register.source_url);
  assert.equal(interestHref(register, {name: 'Resolved Member'}, speakers), register.source_url);
  const known = {...register, name: 'Jess Pugh'};
  assert.equal(interestHref(known, null, new Set(['Jess Pugh'])), '/subject/person/pugh');
});

test('Queensland Robert Katter cannot borrow Bob Katter’s federal alias or speaker name', () => {
  const register = {name: 'Robert Katter', jurisdiction: 'qld', source_url: 'https://register.example/qld.pdf'};
  const person = interestPerson(register, 'n-robert-katter', [
    {name: 'Bob Katter', pid: '10352', states: ['federal'], current: true},
  ], {'robert katter': '10352', 'bob katter': '10352'});
  assert.equal(person, null);
  assert.equal(interestHref(register, person, new Set(['Bob Katter', 'Rob Katter'])), register.source_url);
});

const root = new URL('../public/', import.meta.url);
const read = async file => JSON.parse(await readFile(new URL(file, root), 'utf8'));
const assets = {fetch: async request => {
  const path = new URL(request.url).pathname;
  assert.match(path, /^\/search-catalog\//);
  try { return new Response(await readFile(new URL('.' + path, root))); }
  catch { return new Response('missing', {status: 404}); }
}};

test('rebuilt Queensland interest records retain exact speaker profiles and otherwise use the register', async () => {
  const [roster, index, speakers] = await Promise.all([
    read('parliamentarians.json'), read('interests/index.json'), read('speakers.json'),
  ]);
  const speakerNames = new Set(speakers.map(([name]) => name));
  for (const file of await readdir(new URL('interests/', root))) {
    if (!file.endsWith('.json') || ['index.json', 'recent.json', 'ties-by-donor.json'].includes(file)) continue;
    const register = await read('interests/' + file);
    if (register.jurisdiction !== 'qld' || !Object.values(register.buckets || {}).some(b => b.items?.length)) continue;
    const person = interestPerson(register, file.slice(0, -5), roster.people, index._by_name);
    const profileName = person?.name || (speakerNames.has(register.name) ? register.name : null);
    const canonical = profileName ? personUrl(profileName) : '/subject/person';
    const originals = Object.values(register.buckets).flatMap(b => b.items).map(item => ({
      description: item.description,
      url: (item.url || register.source_url) + (item.page ? '#page=' + item.page : ''),
    }));
    const data = await searchCatalog(new URL('https://opax.test/api/search-all?' + new URLSearchParams({
      q: register.name, kind: 'interest', state: 'qld', per: '100',
    })), assets);
    const rows = data.results.filter(r => r.source === 'Register of interests'
      && r.title.startsWith(register.name + ' — '));
    assert.ok(rows.length, file);
    for (const row of rows) {
      assert.ok(originals.some(o => o.url === row.url && row.snippet.startsWith(o.description)), file);
      assert.equal(row.href, canonical === '/subject/person' ? row.url : canonical, file);
    }
  }
});
