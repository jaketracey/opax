import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { searchCatalog } from '../src/catalog-search.ts';

const read = async path => JSON.parse(await readFile(new URL('../public/' + path, import.meta.url), 'utf8'));
const assets = {
  fetch: async request => new Response(await readFile(new URL('../public' + new URL(request.url).pathname, import.meta.url))),
};
const find = async params => (await searchCatalog(new URL('https://opax.com.au/api/search-all?' +
  new URLSearchParams({ kind: 'interest', ...params })), assets)).results;

test('a chamber search can find a register change and follow the correct member and holder', async () => {
  const { items } = await read('interests/recent.json');
  for (const [house, chamber] of [['house', 'representatives'], ['senate', 'senate']]) {
    const item = items.find(x => x.chamber === house && x.holder === 'spouse') ?? items.find(x => x.chamber === house);
    if (!item) continue;
    const rows = await find({ q: item.name + ' alteration', chamber });
    const row = rows.find(r => r.source === 'Register alteration' && r.url === item.url &&
      r.date === item.date && r.snippet.startsWith(item.description));
    assert.ok(row, chamber);
    assert.equal(row.chamber, house);
    const target = new URL(row.href, 'https://opax.com.au');
    assert.equal(target.pathname, '/declared');
    assert.equal(target.searchParams.get('pid'), item.person_id);
    assert.equal(target.searchParams.get('person'), item.name);
    assert.equal(row.snippet, `${item.description}. ${item.holder === 'unspecified' ? '' : item.holder}. ${item.kind}.`);
  }
});

test('a register search keeps the page of the original evidence alongside its profile', async () => {
  const { people } = await read('interests/index.json');
  for (const id of Object.keys(people)) {
    const p = await read('interests/' + id + '.json');
    const entry = Object.values(p.buckets).flatMap(b => b.items).find(item => item.page);
    if (!entry) continue;
    const rows = await find({ q: p.name, state: p.jurisdiction });
    const hit = rows.find(row => row.source === 'Register of interests' && row.snippet.startsWith(entry.description));
    assert.ok(hit, id);
    assert.equal(hit.url, p.source_url + '#page=' + entry.page);
    assert.match(hit.href, /^\/subject\/person\//);
    return;
  }
  assert.fail('No paginated registers to check');
});
