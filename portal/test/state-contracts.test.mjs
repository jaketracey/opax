import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { stateContractSnapshot } from '../../scripts/state_contract_snapshot.mjs';
import { tableDatabase } from './table-d1-harness.mjs';
import { tableApi } from '../src/table-api.ts';
const bundle = await build({
  stdin: { contents: "export {stateContractsPage} from './src/state-contracts'; export {tool as contracts} from './src/tools/contracts';",
    resolveDir: new URL('../', import.meta.url).pathname },
  bundle: true, write: false, platform: 'node', format: 'esm',
});
const {stateContractsPage, contracts} = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));

const receipt = JSON.parse(await readFile(new URL('../public/state-contracts/manifest.json', import.meta.url)));
const awards = await stateContractSnapshot();

test('the state snapshot keeps source totals, provenance and qualified values', () => {
  assert.equal(awards.length, receipt.count);
  assert.equal(awards.filter(({row}) => row.jurisdiction === 'QLD').length, 72542);
  assert.equal(awards.filter(({row}) => row.jurisdiction === 'ACT' && row.amount === null).length, 86);
  const tas = awards.find(({row}) => row.id === 'tas:14917').row;
  assert.equal(tas.amount, 251368);
  assert.equal(tas.value_basis, 'Estimated total excluding the extension option');
  assert.equal(tas.url, 'https://www.tenders.tas.gov.au/ContractAwarded/Details/14917');
});

test('the state table, website and contracts tool find a cited award without mixing jurisdictions', async () => {
  const selected = awards.filter(({row}) => ['tas:14917', 'tas:14918', 'act:pfs5-8d64:1'].includes(row.id));
  const local = await tableDatabase({ memorySQL: true, datasets: { 'state-contracts': selected } });
  try {
    const env = {TABLE_DB: local.db, ASSETS: {fetch: async () => Response.json(receipt)}};
    const url = new URL('https://opax.com.au/api/table/state-contracts');
    url.searchParams.set('f.jurisdiction', JSON.stringify(['TAS']));
    url.searchParams.set('q', 'perinatal');
    const page = await (await tableApi(new Request(url), env)).json();
    assert.equal(page.total, 1);
    assert.equal(page.rows[0].id, 'tas:14917');
    const output = await contracts.handler(env, {jurisdiction:'tas', query:'perinatal'});
    assert.equal(output.rows[0].amount_aud, 251368);
    assert.equal(output.citations[1].url, page.rows[0].url);
    const html = await stateContractsPage(new URL('https://opax.com.au/money/state-contracts'), env,
      (title, description, links) => `<h1>${title}</h1><p>${description}</p>${links}`);
    assert.equal(html.status, 200);
    assert.match(html.prerender, /Digital Perinatal Mental Health Screening/);
    assert.match(html.prerender, /Estimated total excluding the extension option/);
  } finally { await local.close(); }
});

test('each additional jurisdiction is queryable and keeps its publisher and published value basis', async () => {
  const examples = [
    ['NSW', 'nsw:etendering:43902628-a10f-07da-1b0f26a184832ed9', 5700000000, 'data.open-contracting.org'],
    ['SA', 'sa:dit:2023-24:7', 404591459, 'data.sa.gov.au'],
    ['VIC', 'vic:vago:myki-ticketing', 1960000000, 'www.audit.vic.gov.au'],
    ['WA', 'wa:announcement:swan-ferry-terminals', 41000000, 'www.wa.gov.au'],
    ['NT', 'nt:tgen:owen-springs-katherine-batteries', null, 'territorygeneration.com.au'],
  ];
  const ids = new Set(examples.map(example => example[1]));
  const selected = awards.filter(({row}) => ids.has(row.id));
  const local = await tableDatabase({ memorySQL: true, datasets: { 'state-contracts': selected } });
  try {
    const env = {TABLE_DB: local.db, ASSETS: {fetch: async () => Response.json(receipt)}};
    for (const [jurisdiction, id, value, publisher] of examples) {
      assert.ok(contracts.inputSchema.properties.jurisdiction.enum.includes(jurisdiction.toLowerCase()));
      assert.ok(contracts.askInputSchema.properties.jurisdiction.enum.includes(jurisdiction.toLowerCase()));
      const output = await contracts.handler(env, {jurisdiction: jurisdiction.toLowerCase()});
      assert.equal(output.total, 1);
      assert.equal(output.rows[0].jurisdiction, jurisdiction);
      assert.equal(output.rows[0].amount_aud, value, id);
      assert.equal(new URL(output.citations[1].url).hostname, publisher);
      assert.ok(output.notes.includes(receipt.sources[jurisdiction].coverage));
    }
  } finally { await local.close(); }
});
