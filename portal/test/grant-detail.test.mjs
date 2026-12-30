import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';

const bundle = await build({entryPoints: [new URL('../src/tools/grant-detail.ts', import.meta.url).pathname], bundle: true, write: false, platform: 'node', format: 'esm'});
const {grantReaders} = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));

test('federal recipient links follow published award IDs across labels, rounds and missing catalogue entries', async () => {
  const id = 'abn:12345678901';
  const programs = [
    {id: 'GO1', key: 'go1', n: 'Training'},
    {id: 'GO2', key: 'go2', n: 'Different title'},
    {id: 'activity:Other', key: 'other', n: 'Other'},
  ];
  const record = {
    id, n: 'Example', programs: [['Training', 800], ['Other', 50]],
    grants: [
      {id: 'GA1', pr: 'Training', pid: 'GO2', v: 400},
      {id: 'GA2', n: 'Training', pid: 'activity:Other', v: 250},
      {id: 'GA3', pr: 'Training', pid: 'GO2', v: 100},
      {id: 'GA4', pr: 'Training', pid: 'GO999', v: 50},
      {id: 'GA5', pr: 'Other', v: 50},
    ],
  };
  const files = {
    '/graph/grants.federal.json': {recipients: [{id, sh: 4}], programs},
    '/grants/federal/shard-04.json': {'abn-12345678901': record},
  };
  const env = {COMMUNITY_ORIGIN: 'https://opax.test', ASSETS: {fetch: async req => Response.json(files[new URL(req.url).pathname])}};
  const result = await grantReaders(env).readRecipient({jurisdiction: 'federal', id, detail: 'full'});
  assert.equal(result.isError, false);
  const {program_lookup, coverage, grants} = result.structuredContent;
  assert.deepEqual(grants.map(a => a.id), record.grants.map(a => a.id));
  assert.equal(program_lookup[0].recipient_value, 800);
  assert.deepEqual(program_lookup[0].candidates.map(p => [p.id, p.award_ids]), [['GO2', ['GA1', 'GA3']], ['activity:Other', ['GA2']]]);
  assert.equal(program_lookup[0].candidates[1].opax_url, 'https://opax.test/money/grants?jur=federal&program=activity%3AOther');
  assert.deepEqual(program_lookup[1].candidates, []);
  assert.match(coverage.program_lookup, /whole label/);
});
