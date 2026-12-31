import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { searchCatalog } from '../src/catalog-search.ts';

const assets = {
  fetch: async request => new Response(await readFile(new URL('../public' + new URL(request.url).pathname, import.meta.url))),
};

test('each jurisdiction finds the same grouped lobbying result without duplicating it', async () => {
  for (const [q, states, excluded] of [
    ['Westpac SEC Newgate', ['federal', 'qld'], 'nsw'],
    ['Macquarie Principle Advisory', ['federal', 'nsw', 'vic', 'sa'], 'qld'],
  ]) {
    const find = state => searchCatalog(new URL('https://opax.com.au/api/search-all?' +
      new URLSearchParams({ q, kind: 'access', state })), assets);
    const result = await find('');
    assert.equal(result.total, 1, q);
    for (const state of states) {
      const filtered = await find(state);
      assert.equal(filtered.total, 1, q + ' in ' + state);
      assert.deepEqual(filtered.results, result.results);
    }
    assert.equal((await find(excluded)).total, 0, q + ' in ' + excluded);
  }
});
