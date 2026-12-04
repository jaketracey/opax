// "How many public servants earn more than $1 million?" Ask counts the people each year's annual reports disclose at or
// above a threshold, from the published files, and says what the count covers. Offline, on the real data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const compiled = await build({ stdin: { contents: "export {callTool, askToolSpecs, getTool, ToolInputError} from './src/tools/index';", resolveDir: new URL('../', import.meta.url).pathname }, bundle: true, write: false, platform: 'node', format: 'esm' });
const api = await import('data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const savedFetch = globalThis.fetch;
globalThis.fetch = async () => { throw Error('Threshold count tests must not make network requests'); };
test.after(() => { globalThis.fetch = savedFetch; });

const cache = new Map();
async function asset(path) {
  assert.match(path, /^\/(?:annual|agency)-reports\/[a-z0-9-]+\.json$/);
  if (!cache.has(path)) cache.set(path, JSON.parse(await readFile(new URL('../public' + path, import.meta.url), 'utf8')));
  return cache.get(path);
}
const env = { asset, origin: 'https://opax.test' };
const ask = args => api.callTool(env, 'annual_reports', args, true);
const index = await asset('/annual-reports/index.json');
const years = index.meta.counts.years, latest = years.at(-1), settled = years.at(-2);
const PARTS = ['base_salary', 'bonuses', 'other_benefits', 'superannuation', 'long_service_leave', 'other_long_term', 'termination'];
/** The named rows at or above a threshold, read straight from the year file. */
async function named(year, min, body) {
  const file = await asset(`/annual-reports/remuneration-${year}.json`);
  return file.rows.filter(r => r.kind === 'kmp' && typeof r.total === 'number' && r.total >= min && (!body || body.test(file.tables[r.table_id].body)))
    .filter(r => { const parts = PARTS.reduce((n, k) => n + (r[k] ?? 0), 0); return !(parts > 0 && r.total > 2 * parts); })
    .sort((a, b) => b.total - a.total).map(r => ({ ...r, body: file.tables[r.table_id].body }));
}
/** The head counts of one body's bands whose band and average both sit at or above the threshold. */
async function banded(year, min, body) {
  const file = await asset(`/annual-reports/remuneration-${year}.json`);
  return file.rows.filter(r => /_band$/.test(r.kind) && body.test(file.tables[r.table_id].body) && r.count > 0)
    .filter(r => { const [low] = String(r.band).match(/\d[\d,]*/g).map(n => Number(n.replace(/,/g, ''))); return low >= min && (r.averages?.total ?? low) >= min; })
    .reduce((n, r) => n + r.count, 0);
}
const lead = out => out.citations[0].text;

test('how many public servants earn more than $1 million: a count, its scope, the top names and a link', async () => {
  const out = await ask({ view: 'paid_over' });
  const want = await named(settled, 1_000_000);
  assert.equal(out.min_total, 1_000_000); assert.deepEqual(out.years, [settled]);
  assert.equal(out.named, want.length); assert.equal(out.total, want.length);
  assert.equal(out.people, out.named + out.senior_executives_in_bands + out.other_highly_paid_in_bands);
  assert.ok(out.senior_executives_in_bands > 0 && out.other_highly_paid_in_bands > 0, 'the pay bands add staff the named table does not hold');
  // Reporting on the 2025-26 reports counted 61 people on $1 million or more (The Australian). The same definition here,
  // total remuneration disclosed by Commonwealth entities and companies, lands in that range for the latest full year.
  assert.ok(out.people >= 45 && out.people <= 95, `people at $1m or more: ${out.people}`);
  assert.ok(out.named >= 35 && out.named <= 75, `named at $1m or more: ${out.named}`);
  // The count leads, in a plain sentence that states its scope.
  assert.match(lead(out), new RegExp(`^In ${settled} annual reports, ${out.people} people were disclosed with total remuneration of \\$1,000,000 or more, at \\d+ of the \\d+ Commonwealth entities and companies that reported\\. They are ${out.named} named key management personnel, ${out.senior_executives_in_bands} senior executives? and ${out.other_highly_paid_in_bands} other highly paid staff`));
  assert.equal(out.citations[0].kind, 'count'); assert.equal(out.citations[0].value, out.people);
  for (const c of out.citations.slice(0, 3)) assert.doesNotMatch(c.text.slice(0, 120), /:/, 'a count sentence does not open with a label and a colon');
  // The top names, highest first, as the reports name them.
  assert.deepEqual(out.rows.map(r => r.total), want.slice(0, out.rows.length).map(r => r.total));
  assert.ok(out.rows.length >= 4 && out.rows.every(r => r.name && r.body && r.year === settled && r.total >= 1_000_000));
  assert.ok(out.citations.some(c => c.text.includes(out.rows[0].name) && c.text.includes('$' + Math.round(out.rows[0].total).toLocaleString('en-AU'))));
  assert.ok(out.citations.every(c => c.remuneration === undefined), 'the names are examples under the count, not a pay table');
  // Which bodies, the years around it, and the page to explore.
  assert.ok(out.by_body.length >= 5 && out.by_body[0].people >= out.by_body[1].people && out.by_body.every(b => b.people === b.named + b.band_staff));
  assert.match(out.citations[1].text, new RegExp(`^${out.by_body[0].body.replace(/[()]/g, '\\$&')} had the most people at \\$1,000,000 or more in ${settled}, with ${out.by_body[0].people}`));
  assert.match(out.citations[2].text, new RegExp(`in ${latest} \\(\\d+ named\\), so far, from \\d+ of about \\d+ bodies`));
  assert.equal(out.list, 'https://opax.test/official-reports/annual-reports');
  assert.match(out.notes.join(' '), new RegExp(`${latest} reports are still arriving`));
  assert.match(out.notes.join(' '), /it includes superannuation, bonuses.*government companies and corporations \(Australia Post, NBN Co/);
});

test('other thresholds and years count the same way, and fewer people clear a higher bar', async () => {
  let previous = Infinity;
  for (const min of [500_000, 800_000, 1_000_000, 2_000_000]) {
    const out = await ask({ view: 'paid_over', min_total: min, year: settled });
    assert.equal(out.named, (await named(settled, min)).length, String(min));
    assert.ok(out.people < previous && out.people >= out.named, `${min}: ${out.people}`);
    assert.match(lead(out), new RegExp(`total remuneration of \\$${min.toLocaleString('en-AU')} or more`));
    previous = out.people;
  }
  for (const year of [years[0], years.at(-3), latest]) {
    const out = await ask({ view: 'paid_over', year });
    assert.equal(out.named, (await named(year, 1_000_000)).length, year); assert.ok(out.citations.slice(0, 2).some(c => new RegExp(`^In (?:the )?${year} annual reports`).test(c.text)), year);
  }
  // The reporting was on the 2025-26 reports; that year is still arriving here, and the answer says how far it has got.
  const now = await ask({ view: 'paid_over', year: latest });
  const reported = y => index.meta.counts.by_year[y].kmp_bodies;
  if (reported(latest) < reported(settled) * 0.9) {
    // Asked about the part-year itself, the latest full year is still the headline and the part-year is marked as a count so far.
    const full = await ask({ view: 'paid_over', year: settled });
    assert.match(lead(now), new RegExp(`^${settled} is the latest full year of annual reports, and ${full.people} people were disclosed in it with total remuneration of \\$1,000,000 or more \\(${full.named} of them named\\)\\. The ${latest} count is incomplete, because only ${reported(latest)} of about ${reported(settled)} bodies`));
    assert.equal(now.citations[0].value, full.people);
    assert.match(now.citations[1].text, new RegExp(`^In the ${latest} annual reports loaded so far, ${now.people} people were disclosed.* at \\d+ of the ${reported(latest)} Commonwealth entities and companies that reported`));
    assert.match(now.notes.join(' '), new RegExp(`${latest} is incomplete`));
  } else assert.match(lead(now), new RegExp(`^In ${latest} annual reports`));
});

test('one body: the named executives and the banded staff of that body only', async () => {
  const post = await ask({ view: 'paid_over', body: 'Australia Post' });
  const want = await named(settled, 1_000_000, /^Australian Postal Corporation$/);
  assert.equal(post.named, want.length); assert.ok(post.rows.every(r => r.body === 'Australian Postal Corporation'));
  assert.match(lead(post), new RegExp(`${post.people} people were disclosed with total remuneration of \\$1,000,000 or more, at Australian Postal Corporation\\.`));
  // Future Fund staff over $1 million are mostly in the "other highly paid staff" bands, not the named table.
  const fund = await ask({ view: 'paid_over', body: 'Future Fund Management Agency' });
  const staff = await banded(settled, 1_000_000, /^Future Fund Management Agency$/);
  assert.ok(staff > 0); assert.equal(fund.other_highly_paid_in_bands + fund.senior_executives_in_bands, staff);
  assert.equal(fund.people, fund.named + staff);
});

test('published figures that contradict each other are left out of the count and listed', async () => {
  // 2020-21: a named total of $68 million against components of about $40,000.
  const file = await asset('/annual-reports/remuneration-2020-21.json');
  const wrong = file.rows.filter(r => r.kind === 'kmp' && r.total >= 1_000_000 && (() => { const parts = PARTS.reduce((n, k) => n + (r[k] ?? 0), 0); return parts > 0 && r.total > 2 * parts; })());
  assert.ok(wrong.length >= 1 && wrong.some(r => r.total > 50_000_000));
  const old = await ask({ view: 'paid_over', year: '2020-21' });
  assert.equal(old.named, file.rows.filter(r => r.kind === 'kmp' && r.total >= 1_000_000).length - wrong.length);
  assert.ok(old.rows.every(r => r.total < 10_000_000)); assert.match(old.notes.join(' '), /Left out because the published figures contradict each other/);
  // A band printed as over $2 million whose average is about $230,000 is a misprinted label, not six people on $2 million.
  const year = await asset(`/annual-reports/remuneration-${latest}.json`);
  const misprinted = year.rows.filter(r => /_band$/.test(r.kind) && r.count > 0 && Number(String(r.band).match(/\d[\d,]*/)?.[0].replace(/,/g, '')) >= 2_000_000 && r.averages?.total < 500_000);
  if (misprinted.length) {
    const body = year.tables[misprinted[0].table_id].body, out = await ask({ view: 'paid_over', year: latest, min_total: 2_000_000 });
    assert.ok(!out.by_body.some(b => b.body === body && b.band_staff >= misprinted[0].count), body);
    assert.match(out.notes.join(' '), /Left out because the published figures contradict each other/);
  }
  // The plain list of rows over a threshold leaves the same rows out, and defaults to the latest full year.
  const list = await ask({ view: 'remuneration', min_total: 2_000_000 });
  assert.ok(list.rows.length && list.rows.every(r => r.year === settled && r.total >= 2_000_000 && r.total < 10_000_000));
  assert.match(list.notes.join(' '), new RegExp(`Defaulted to ${settled}`));
  const all = await ask({ view: 'remuneration', min_total: 2_000_000, year: '2020-21' });
  assert.ok(all.rows.every(r => r.total < 10_000_000)); assert.match(all.notes.join(' '), /Left out because the published total contradicts its own components/);
});

test('a state: agency heads at or above a threshold, from the agency reports held', async () => {
  const facts = (await asset('/agency-reports/facts-vic.json')).facts.filter(f => f.metric === 'head_remuneration');
  const out = await ask({ view: 'paid_over', jurisdiction: 'vic', min_total: 500_000, limit: 8 });
  assert.ok(out.total >= 20 && out.total < new Set(facts.map(f => f.agency)).size, `Victorian heads at $500,000 or more: ${out.total}`);
  assert.match(lead(out), new RegExp(`^${out.total} agencies print head remuneration of \\$500,000 or more \\(a pay band counted by its lower bound\\)`));
  assert.equal(new Set(out.rows.map(r => r.agency)).size, out.rows.length, 'one row an agency');
  assert.ok(out.rows.every(r => r.metric === 'head_remuneration' && r.jurisdiction === 'Vic' && r.page && r.quote));
  // Amounts printed as "$890 000–$900 000" and "$0.81 million" are read as printed, and placed in order.
  const every = await api.callTool(env, 'agency_reports', { view: 'facts', jurisdiction: 'vic', metric: 'head_remuneration', min_value: 800_000, limit: 10 }, true);
  const names = every.rows.map(r => r.agency);
  assert.ok(names.includes('Department of Treasury and Finance') && names.includes('Victoria Police'), names.join('; '));
  assert.ok(names.indexOf('Department of Treasury and Finance') < names.indexOf('Victoria Police'));
  const higher = await ask({ view: 'paid_over', jurisdiction: 'vic', min_total: 900_000 });
  assert.ok(higher.total > 0 && higher.total < every.total);
});

test('the count is an Ask view: the description offers it and the public schema is unchanged', async () => {
  const spec = api.askToolSpecs.find(t => t.name === 'annual_reports');
  assert.ok(spec.input.properties.view.enum.includes('paid_over')); assert.match(spec.description, /view=paid_over counts the people paid min_total or more in a year/);
  assert.equal(api.getTool('annual_reports').inputSchema.properties.view.enum.includes('paid_over'), false);
  await assert.rejects(() => api.callTool(env, 'annual_reports', { view: 'paid_over' }), e => e instanceof api.ToolInputError);
  await assert.rejects(() => api.callTool(env, 'agency_reports', { view: 'facts', jurisdiction: 'Vic', metric: 'head_remuneration', min_value: 500000 }), e => e instanceof api.ToolInputError);
  // Other callers' list of rows over a threshold still spans every year, as before.
  const everyYear = await api.callTool(env, 'annual_reports', { view: 'remuneration', min_total: 2_000_000, limit: 8 });
  assert.ok(new Set(everyYear.rows.map(r => r.year)).size > 1);
  await assert.rejects(() => ask({ view: 'paid_over', person: 'Paul Graham' }), e => e instanceof api.ToolInputError);
});
