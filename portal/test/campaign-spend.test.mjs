import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const built = await build({ entryPoints: [new URL('../src/tools/campaign-spend.ts', import.meta.url).pathname], bundle: true, write: false, platform: 'browser', format: 'esm' });
const { campaignSpend } = await import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64'));
const hub = JSON.parse(await readFile(new URL('../public/gov-advertising/data.json', import.meta.url)));
const env = { asset: async path => { assert.equal(path, '/gov-advertising/data.json'); return hub; } };

test('calendar year and campaign period survive both the ranking and its follow-up', async () => {
  const ranked = await campaignSpend(env, { financial_year: '2018-19', entity: 'Bendigo Kangan Institute' });
  const i = ranked.rows.findIndex(r => r.campaign === '2018 semester 2 advertising');
  const row = ranked.rows[i];
  assert.equal(row.campaign_period, '1 April 2018 – 31 July 2018*');
  assert.match(row.period_note, /annual report covers the 2018 calendar year/);
  assert.match(ranked.citations[i].text, /1 April 2018 - 31 July 2018/);
  assert.ok(ranked.citations[i].text.includes(row.period_note));
  const detail = await campaignSpend(env, row.follow_up);
  assert.equal(detail.rows.length, 5);
  assert.equal(detail.rows.find(r => r.category === row.category).source_locator, row.source_locator);
  assert.ok(detail.rows.every(r => r.period_note === row.period_note));
  assert.ok(detail.citations.every(c => c.text.includes(row.period_note)));
});

test('a missing price keeps the cross-year disclosure in its citation', async () => {
  const result = await campaignSpend(env, { campaign: 'MOMA at NGV', financial_year: '2018-19' });
  const i = result.rows.findIndex(r => r.total_cents === null);
  assert.equal(result.rows[i].source_value, '-');
  assert.equal(result.citations[i].value, undefined);
  assert.match(result.citations[i].text, /Campaign spanned the 2017–18 and 2018–19 financial years/);
  assert.match(result.citations[i].text, /9 June 2018 - 7 October 2018/);
});

test('both published media buys retain the included print costs in results and citations', async () => {
  for (const financial_year of ['2017-18', '2018-19']) {
    const params = { entity: 'VRGF', financial_year };
    const campaign = 'In-venue convenience advertising';
    for (const args of [{ ...params, limit: 15 }, { ...params, campaign }]) {
      const result = await campaignSpend(env, args);
      const i = result.rows.findIndex(r => r.campaign === campaign && r.category === 'Media advertising buy');
      assert.match(result.rows[i].source_value, /print costs included/);
      assert.match(result.citations[i].text, /print costs included/);
      assert.equal(result.citations[i].value, result.rows[i].total_cents / 100);
    }
  }
});

test('unsupported and partial years do not imply coverage or absence of spending', async () => {
  for (const args of [{ financial_year: '2024-25' }, { campaign: 'SafeScript', financial_year: '2024-25' }, { since: '2019-01-01', until: '2019-06-30' }]) {
    const result = await campaignSpend(env, args);
    assert.equal(result.total, 0);
    assert.equal(result.coverage.since, null);
    assert.equal(result.coverage.until, null);
    assert.match(result.notes.join(' '), /2017-18 and 2018-19/);
    assert.doesNotMatch(result.notes.join(' '), /No campaign cost is published/);
  }
});

test('corrected duration labels apply only to the matching source snapshot and table', async () => {
  for (const [campaign, expected] of [
    ['Automotive Transition Campaign', '20 July – 30 November 2017'],
    ['Carbon monoxide awareness (extension)', '17 June – 29 July 2018'],
  ]) {
    const args = { campaign, financial_year: '2017-18' };
    const original = hub.rows.filter(r => r.campaign === campaign && r.financial_year === args.financial_year);
    const result = await campaignSpend(env, args);
    assert.equal(result.rows.length, 5);
    for (const [i, row] of result.rows.entries()) {
      assert.equal(row.campaign_period, expected);
      assert.ok(result.citations[i].text.includes(expected.replace('–', '-')));
      assert.equal(row.total_cents, original[i].total_cents);
      assert.equal(row.period_source_snapshot.slice(0, 10), '2026-12-29');
      assert.match(row.period_source_sha256, /^[a-f0-9]{64}$/);
    }
    for (const change of [{ snapshot: '2027-01-01' }, { sha256: 'f'.repeat(64) }, { table_sha256: 'a'.repeat(64) }, { campaign_period: 'Revised dates' }]) {
      const source = { ...original[0], ...change };
      const next = await campaignSpend({ asset: async () => ({ rows: [source] }) }, args);
      assert.equal(next.rows[0].campaign_period, source.campaign_period);
      assert.equal(next.rows[0].period_source_snapshot, undefined);
    }
  }
});

test('reporting notes recovered from the 2017–18 page stay with their own cost cells', async () => {
  const result = await campaignSpend(env, { campaign: '2018 recruitment', financial_year: '2017-18' });
  assert.equal(result.rows.length, 5);
  assert.ok(result.rows.every(r => r.period_note.includes('Federation Training’s annual report covers the 2017 calendar year')));
  assert.ok(result.citations.every(c => c.text.includes('2017 calendar year')));
  const adjacent = await campaignSpend(env, { campaign: 'Small Business Festival Victoria', financial_year: '2017-18' });
  assert.equal(adjacent.rows.length, 5);
  assert.ok(adjacent.rows.every(r => !r.period_note && !r.period_source_snapshot));
});

test('missing duration and inconsistent source notes stay separate from published periods', async () => {
  for (const [campaign, warning] of [
    ['Seasonal Influenza', /leaves the duration blank/],
    ['Revolutions', /2017–18 ended before the listed start date/],
    ['Terracotta Warriors', /2017–18 ended before the listed start date/],
  ]) {
    const result = await campaignSpend(env, { campaign, financial_year: '2018-19' });
    assert.equal(result.total, 5);
    for (const [i, row] of result.rows.entries()) {
      const original = hub.rows.find(r => r.id === row.id);
      assert.equal(row.campaign_period, original.campaign_period);
      assert.equal(row.period_note, original.period_note);
      assert.match(row.period_warning, warning);
      assert.match(result.citations[i].text, warning);
    }
    const sample = hub.rows.find(r => r.id === result.rows[0].id);
    for (const change of [{ sha256: '1'.repeat(64) }, { table_sha256: '2'.repeat(64) }, { campaign_period: 'Updated' }]) {
      const changed = await campaignSpend({ asset: async () => ({ rows: [{ ...sample, ...change }] }) }, { campaign });
      assert.equal(changed.rows[0].period_warning, undefined);
    }
  }
  const previous = await campaignSpend(env, { campaign: 'Seasonal Influenza', financial_year: '2017-18' });
  assert.ok(previous.rows.every(r => !r.period_warning && r.campaign_period));
  const valid = await campaignSpend(env, { campaign: 'MOMA at NGV', financial_year: '2018-19' });
  assert.ok(valid.rows.every(r => !r.period_warning && r.period_note));
});
